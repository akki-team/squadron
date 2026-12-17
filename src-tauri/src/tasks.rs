use serde::Serialize;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const TAIL: u64 = 64 * 1024;

#[derive(Serialize)]
pub struct Output {
    path: PathBuf,
    text: String,
}

fn root() -> PathBuf {
    let base = std::env::var_os("CLAUDE_CODE_TMPDIR").map(PathBuf::from);
    #[cfg(unix)]
    return base
        .unwrap_or_else(|| "/tmp".into())
        .join(format!("claude-{}", unsafe { libc::getuid() }));
    #[cfg(not(unix))]
    return base.unwrap_or_else(std::env::temp_dir).join("claude");
}

fn read(root: &Path, session: &str, task: &str) -> Option<Output> {
    let safe = |id: &str| {
        !id.is_empty()
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
    };
    if !safe(session) || !safe(task) {
        return None;
    }
    let path = std::fs::read_dir(root)
        .ok()?
        .flatten()
        .map(|project| {
            project
                .path()
                .join(session)
                .join("tasks")
                .join(format!("{task}.output"))
        })
        .find(|path| path.is_file())?;
    let mut file = File::open(&path).ok()?;
    let size = file.metadata().ok()?.len();
    file.seek(SeekFrom::Start(size.saturating_sub(TAIL))).ok()?;
    let mut bytes = Vec::new();
    file.take(TAIL).read_to_end(&mut bytes).ok()?;
    if size > TAIL {
        let cut = bytes.iter().position(|b| *b == b'\n').map_or(0, |i| i + 1);
        bytes.drain(..cut);
    }
    Some(Output {
        path,
        text: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

#[tauri::command(async)]
pub fn task_output(session: String, task_id: String) -> Option<Output> {
    read(&root(), &session, &task_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_end_of_a_running_task_output() {
        let root = std::env::temp_dir().join(format!("squadron-tasks-{}", std::process::id()));
        let dir = root.join("-home-demo").join("s-1").join("tasks");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::create_dir_all(root.join("-home-other")).unwrap();
        std::fs::write(dir.join("b1.output"), "tick 1\ntick 2\n").unwrap();
        std::fs::write(dir.join("b2.output"), "0123456789\n".repeat(10_000)).unwrap();

        let short = read(&root, "s-1", "b1").unwrap();
        assert_eq!(short.text, "tick 1\ntick 2\n");
        assert_eq!(short.path, dir.join("b1.output"));
        let long = read(&root, "s-1", "b2").unwrap().text;
        assert!(long.len() as u64 <= TAIL && long.starts_with("0123456789\n"));
        assert!(read(&root, "s-1", "b3").is_none());
        assert!(read(&root, "../-home-demo/s-1", "b1").is_none());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
