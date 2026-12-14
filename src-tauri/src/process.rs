use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub type Change = (OsString, Option<OsString>);

pub fn command(program: impl AsRef<OsStr>) -> Command {
    let path = host_env().iter().find(|(key, _)| key == "PATH");
    let mut cmd = Command::new(on_path(
        program.as_ref(),
        path.and_then(|(_, v)| v.as_deref()),
    ));
    clean(&mut cmd);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut cmd, CREATE_NO_WINDOW);
    cmd
}

// A bare name with PATH overridden makes std fork() the whole app instead of posix_spawn.
fn on_path(program: &OsStr, path: Option<&OsStr>) -> PathBuf {
    let program = Path::new(program);
    match path {
        Some(path) if program.components().count() == 1 => std::env::split_paths(path)
            .map(|dir| dir.join(program))
            .find(|file| executable(file))
            .unwrap_or_else(|| program.into()),
        _ => program.into(),
    }
}

fn executable(file: &Path) -> bool {
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(file).is_ok_and(|m| {
        #[cfg(unix)]
        return m.is_file() && m.permissions().mode() & 0o111 != 0;
        #[cfg(not(unix))]
        m.is_file()
    })
}

pub fn clean(cmd: &mut Command) {
    for (key, value) in host_env() {
        match value {
            Some(value) => cmd.env(key, value),
            None => cmd.env_remove(key),
        };
    }
}

pub fn host_env() -> &'static [Change] {
    static CHANGES: OnceLock<Vec<Change>> = OnceLock::new();
    CHANGES.get_or_init(|| outside_appimage(std::env::var_os("APPDIR"), std::env::vars_os()))
}

fn outside_appimage(
    appdir: Option<OsString>,
    vars: impl Iterator<Item = (OsString, OsString)>,
) -> Vec<Change> {
    let mut changes: Vec<Change> = vec![("LD_LIBRARY_PATH".into(), None)];
    let Some(appdir) = appdir.map(PathBuf::from) else {
        return changes;
    };
    let mount = match (appdir.parent(), appdir.file_name()) {
        (Some(parent), Some(name)) if name.to_string_lossy().starts_with(".mount_") => {
            format!("{}/.mount_", parent.display())
        }
        _ => appdir.display().to_string(),
    };
    for (key, value) in vars {
        let Some(value) = value.to_str().filter(|_| key != "LD_LIBRARY_PATH") else {
            continue;
        };
        if !value.split(':').any(|p| p.starts_with(&mount)) {
            continue;
        }
        let kept: Vec<&str> = value
            .split(':')
            .filter(|p| !p.is_empty() && !p.starts_with(&mount))
            .collect();
        changes.push((key, (!kept.is_empty()).then(|| kept.join(":").into())));
    }
    changes.extend(["APPIMAGE", "ARGV0"].map(|key| (key.into(), None)));
    changes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn changes(appdir: Option<&str>, vars: &[(&str, &str)]) -> Vec<(String, Option<String>)> {
        outside_appimage(
            appdir.map(Into::into),
            vars.iter().map(|(k, v)| (k.into(), v.into())),
        )
        .into_iter()
        .map(|(k, v)| {
            (
                k.into_string().unwrap(),
                v.map(|v| v.into_string().unwrap()),
            )
        })
        .collect()
    }

    #[cfg(unix)]
    #[test]
    fn a_bare_name_is_resolved_on_the_overridden_path() {
        let sh = on_path("sh".as_ref(), Some("/nowhere:/bin:/usr/bin".as_ref()));
        assert!(sh.is_absolute() && sh.ends_with("sh"), "{sh:?}");
        assert_eq!(on_path("sh".as_ref(), None), PathBuf::from("sh"));
        assert_eq!(
            on_path("missing-x".as_ref(), Some("/bin".as_ref())),
            PathBuf::from("missing-x")
        );
        assert_eq!(
            on_path("./sh".as_ref(), Some("/bin".as_ref())),
            PathBuf::from("./sh")
        );
    }

    #[test]
    fn outside_an_appimage_only_ld_library_path_goes() {
        assert_eq!(
            changes(None, &[("PYTHONHOME", "/usr")]),
            [("LD_LIBRARY_PATH".into(), None)]
        );
    }

    #[test]
    fn variables_pointing_into_any_appimage_mount_go() {
        let vars = [
            ("APPDIR", "/tmp/.mount_SquadrNew"),
            ("PYTHONHOME", "/tmp/.mount_SquadrNew/usr/"),
            (
                "PYTHONPATH",
                "/tmp/.mount_SquadrNew/usr/share/pyshared/:/tmp/.mount_SquadrOld/usr/share/pyshared/:",
            ),
            ("OWD", "/tmp/.mount_SquadrOld/usr"),
            (
                "PATH",
                "/home/me/bin:/tmp/.mount_SquadrNew/usr/bin/:/usr/bin",
            ),
            (
                "XDG_DATA_DIRS",
                "/tmp/.mount_SquadrNew/usr/share/:/usr/share",
            ),
            ("LD_LIBRARY_PATH", "/tmp/.mount_SquadrNew/usr/lib"),
            ("HOME", "/home/me"),
            ("EDITOR", "/tmp/.mountain/vi"),
        ];
        let mut got = changes(Some("/tmp/.mount_SquadrNew"), &vars);
        got.sort();
        let none = |k: &str| (k.to_string(), None);
        let some = |k: &str, v: &str| (k.to_string(), Some(v.to_string()));
        assert_eq!(
            got,
            [
                none("APPDIR"),
                none("APPIMAGE"),
                none("ARGV0"),
                none("LD_LIBRARY_PATH"),
                none("OWD"),
                some("PATH", "/home/me/bin:/usr/bin"),
                none("PYTHONHOME"),
                none("PYTHONPATH"),
                some("XDG_DATA_DIRS", "/usr/share"),
            ]
        );
    }

    #[test]
    fn an_extracted_appimage_strips_its_own_dir() {
        let got = changes(
            Some("/tmp/appimage_extracted_1"),
            &[
                ("GTK_PATH", "/tmp/appimage_extracted_1/usr/lib/gtk-3.0"),
                ("PATH", "/tmp/.mount_x/bin:/bin"),
            ],
        );
        assert!(got.contains(&("GTK_PATH".into(), None)));
        assert!(!got.iter().any(|(k, _)| k == "PATH"));
    }
}
