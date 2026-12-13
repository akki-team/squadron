#[cfg(any(target_os = "macos", test))]
use std::{
    io,
    path::{Component, Path, PathBuf},
};
use tauri::{AppHandle, ipc::Channel};
use tauri_plugin_updater::UpdaterExt;

#[tauri::command]
pub async fn install_update(app: AppHandle, progress: Channel<f64>) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Squadron is up to date.")?;
    let mut done = 0u64;
    let bytes = update
        .download(
            |chunk, total| {
                done += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let _ = progress.send(done as f64 / total as f64);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    if let Some(bundle) = std::env::current_exe().ok().as_deref().and_then(bundle_of) {
        match swap_contents(&bundle, &bytes) {
            Ok(()) => return Ok(()),
            Err(e) => log::warn!("in-place update failed, replacing the whole bundle: {e}"),
        }
    }
    update.install(&bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn relaunch_after_update(app: AppHandle) {
    #[cfg(target_os = "macos")]
    if let Some(bundle) = std::env::current_exe().ok().as_deref().and_then(bundle_of) {
        match open_once_closed(&bundle) {
            Ok(()) => return app.exit(0),
            Err(e) => log::warn!("cannot wait to relaunch, restarting at once: {e}"),
        }
    }
    app.request_restart();
}

// The Dock gives an instance opened while the old one still runs a tile apart from the pinned one
#[cfg(target_os = "macos")]
fn open_once_closed(bundle: &Path) -> io::Result<()> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};

    Command::new("/bin/sh")
        .arg("-c")
        .arg(r#"while kill -0 "$1" 2>/dev/null; do sleep 0.1; done; exec /usr/bin/open "$0""#)
        .arg(bundle)
        .arg(std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .map(|_| ())
}

#[cfg(target_os = "macos")]
fn bundle_of(exe: &Path) -> Option<PathBuf> {
    let bundle = exe.parent()?.parent()?.parent()?;
    (bundle.extension()? == "app").then(|| bundle.to_path_buf())
}

#[cfg(target_os = "macos")]
fn swap_contents(bundle: &Path, archive: &[u8]) -> io::Result<()> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    let staging = bundle.join(".update");
    let staged = stage(&staging, archive)?;
    let current = bundle.join("Contents");
    let from = CString::new(staged.as_os_str().as_bytes())?;
    let to = CString::new(current.as_os_str().as_bytes())?;
    // SAFETY: both pointers are NUL-terminated strings that outlive the call.
    let swapped = unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), libc::RENAME_SWAP) } == 0;
    let error = io::Error::last_os_error();
    let _ = std::fs::remove_dir_all(&staging);
    if !swapped {
        return Err(error);
    }
    let _ = std::process::Command::new("touch").arg(bundle).status();
    Ok(())
}

#[cfg(any(target_os = "macos", test))]
fn stage(staging: &Path, archive: &[u8]) -> io::Result<PathBuf> {
    let _ = std::fs::remove_dir_all(staging);
    let unpacked = unpack(staging, archive);
    if unpacked.is_err() {
        let _ = std::fs::remove_dir_all(staging);
    }
    unpacked
}

#[cfg(any(target_os = "macos", test))]
fn unpack(staging: &Path, archive: &[u8]) -> io::Result<PathBuf> {
    std::fs::create_dir_all(staging)?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(archive));
    for entry in tar.entries()? {
        let mut entry = entry?;
        let path = entry.path()?.into_owned();
        let mut parts = path.components();
        let top = parts.next();
        if !matches!(top, Some(Component::Normal(name)) if Path::new(name).extension().is_some_and(|e| e == "app"))
        {
            return Err(io::Error::other(format!(
                "{} is outside the app",
                path.display()
            )));
        }
        let inner: PathBuf = parts.collect();
        if inner.as_os_str().is_empty() {
            continue;
        }
        if !inner
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
        {
            return Err(io::Error::other(format!(
                "{} leaves the app",
                path.display()
            )));
        }
        let target = staging.join(&inner);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        entry.unpack(&target)?;
    }
    let contents = staging.join("Contents");
    if !contents.join("Info.plist").is_file() {
        return Err(io::Error::other("The update holds no app."));
    }
    Ok(contents)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn archive(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(
            Vec::new(),
            flate2::Compression::fast(),
        ));
        for (path, body) in files {
            let mut header = tar::Header::new_gnu();
            header.set_size(body.len() as u64);
            header.set_mode(0o755);
            tar.append_data(&mut header, path, *body).unwrap();
        }
        tar.into_inner().unwrap().finish().unwrap()
    }

    fn staging() -> PathBuf {
        std::env::temp_dir().join(format!("squadron-update-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn stages_the_contents_without_the_app_folder() {
        let dir = staging();
        let contents = stage(
            &dir,
            &archive(&[
                ("Squadron.app/Contents/Info.plist", b"plist"),
                ("Squadron.app/Contents/MacOS/squadron", b"binary"),
            ]),
        )
        .unwrap();
        assert_eq!(contents, dir.join("Contents"));
        assert_eq!(
            std::fs::read(contents.join("MacOS/squadron")).unwrap(),
            b"binary"
        );
        assert!(!dir.join("Squadron.app").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_what_is_not_one_app() {
        let cases: [&[(&str, &[u8])]; 2] = [
            &[("Squadron.app/Contents/MacOS/squadron", b"binary")],
            &[
                ("Squadron.app/Contents/Info.plist", b"plist"),
                ("other/file", b"x"),
            ],
        ];
        for files in cases {
            let dir = staging();
            assert!(stage(&dir, &archive(files)).is_err());
            assert!(!dir.exists());
        }
    }
}
