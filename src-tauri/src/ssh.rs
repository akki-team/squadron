use ssh_encoding::Encode;
use ssh_key::PrivateKey;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const ADD_IDENTITY: u8 = 17;
const SUCCESS: u8 = 6;

pub static OWN_AGENT: OnceLock<PathBuf> = OnceLock::new();
static OWN_PROCESS: Mutex<Option<std::process::Child>> = Mutex::new(None);
static TRUSTED: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);

pub const WRONG: &str = "Wrong passphrase.";

pub enum Key {
    Plain,
    Encrypted(Box<PrivateKey>),
}

pub fn read(path: &Path) -> Result<Key, String> {
    let text = std::fs::read_to_string(path)
        .map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    let key = PrivateKey::from_openssh(&text).map_err(|_| {
        format!(
            "{} is not a private key in the OpenSSH format, which Squadron reads. The user can load it with !ssh-add {}",
            path.display(),
            path.display()
        )
    })?;
    Ok(if key.is_encrypted() {
        Key::Encrypted(Box::new(key))
    } else {
        Key::Plain
    })
}

pub fn unlock(key: &PrivateKey, passphrase: &str) -> Option<PrivateKey> {
    key.decrypt(passphrase).ok()
}

fn message(key: &PrivateKey) -> Result<Vec<u8>, String> {
    let mut body = vec![ADD_IDENTITY];
    key.key_data()
        .encode(&mut body)
        .map_err(|e| e.to_string())?;
    key.comment().encode(&mut body).map_err(|e| e.to_string())?;
    let mut out = (body.len() as u32).to_be_bytes().to_vec();
    out.extend(body);
    Ok(out)
}

#[derive(Debug, PartialEq)]
pub enum Peer {
    Verified,
    Unverified,
    Foreign,
}

#[cfg(target_os = "linux")]
fn credentials(stream: &std::os::unix::net::UnixStream) -> Option<(u32, u32)> {
    use std::os::fd::AsRawFd;
    let mut cred: libc::ucred = unsafe { std::mem::zeroed() };
    let mut len = std::mem::size_of::<libc::ucred>() as libc::socklen_t;
    let done = unsafe {
        libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::SO_PEERCRED,
            &mut cred as *mut _ as *mut libc::c_void,
            &mut len,
        )
    };
    (done == 0).then_some((cred.pid as u32, cred.uid))
}

#[cfg(target_os = "macos")]
fn credentials(stream: &std::os::unix::net::UnixStream) -> Option<(u32, u32)> {
    use std::os::fd::AsRawFd;
    let fd = stream.as_raw_fd();
    let (mut uid, mut gid) = (0, 0);
    if unsafe { libc::getpeereid(fd, &mut uid, &mut gid) } != 0 {
        return None;
    }
    let mut pid: libc::pid_t = 0;
    let mut len = std::mem::size_of::<libc::pid_t>() as libc::socklen_t;
    let done = unsafe {
        libc::getsockopt(
            fd,
            libc::SOL_LOCAL,
            libc::LOCAL_PEERPID,
            &mut pid as *mut _ as *mut libc::c_void,
            &mut len,
        )
    };
    (done == 0).then_some((pid as u32, uid))
}

#[cfg(all(unix, not(any(target_os = "linux", target_os = "macos"))))]
fn credentials(_: &std::os::unix::net::UnixStream) -> Option<(u32, u32)> {
    None
}

#[cfg(target_os = "linux")]
fn executable(pid: u32) -> Option<PathBuf> {
    Some(PathBuf::from(format!("/proc/{pid}/exe")))
}

#[cfg(target_os = "macos")]
fn executable(pid: u32) -> Option<PathBuf> {
    use std::os::unix::ffi::OsStrExt;
    let mut buf = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    let n = unsafe {
        libc::proc_pidpath(
            pid as libc::c_int,
            buf.as_mut_ptr() as *mut libc::c_void,
            buf.len() as u32,
        )
    };
    (n > 0).then(|| PathBuf::from(std::ffi::OsStr::from_bytes(&buf[..n as usize])))
}

#[cfg(all(unix, not(any(target_os = "linux", target_os = "macos"))))]
fn executable(_: u32) -> Option<PathBuf> {
    None
}

#[cfg(unix)]
fn judge(stream: &std::os::unix::net::UnixStream, own: Option<u32>, root: u32) -> Peer {
    use std::os::unix::fs::MetadataExt;
    let Some((pid, uid)) = credentials(stream) else {
        return Peer::Unverified;
    };
    if uid != unsafe { libc::geteuid() } && uid != root {
        return Peer::Foreign;
    }
    if let Some(own) = own {
        return if pid == own {
            Peer::Verified
        } else {
            Peer::Foreign
        };
    }
    let root_owned = executable(pid)
        .and_then(|exe| std::fs::metadata(exe).ok())
        .is_some_and(|m| m.uid() == root && m.mode() & 0o022 == 0);
    if root_owned {
        Peer::Verified
    } else {
        Peer::Unverified
    }
}

#[cfg(unix)]
fn connect(socket: &Path) -> Result<(std::os::unix::net::UnixStream, Peer), String> {
    let stream = std::os::unix::net::UnixStream::connect(socket)
        .map_err(|e| format!("Cannot reach the SSH agent at {}: {e}", socket.display()))?;
    let own = (OWN_AGENT.get().map(PathBuf::as_path) == Some(socket))
        .then(|| OWN_PROCESS.lock().unwrap().as_ref().map(|c| c.id()))
        .map(|pid| pid.unwrap_or(0));
    let peer = judge(&stream, own, 0);
    let trusted = TRUSTED
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|set| set.contains(socket));
    Ok(match peer {
        Peer::Unverified if trusted => (stream, Peer::Verified),
        _ => (stream, peer),
    })
}

#[cfg(unix)]
pub fn peer(socket: &Path) -> Result<Peer, String> {
    connect(socket).map(|(_, peer)| peer)
}

#[cfg(not(unix))]
pub fn peer(_: &Path) -> Result<Peer, String> {
    Err("Squadron loads SSH keys on Linux and macOS only.".into())
}

#[cfg(unix)]
pub fn add(socket: &Path, key: &PrivateKey, trust: bool) -> Result<(), String> {
    use std::io::{Read, Write};
    let (mut stream, peer) = connect(socket)?;
    match peer {
        Peer::Verified => {}
        Peer::Unverified if trust => {
            TRUSTED
                .lock()
                .unwrap()
                .get_or_insert_default()
                .insert(socket.to_path_buf());
        }
        Peer::Unverified => {
            return Err(format!(
                "Squadron cannot check which program serves the SSH agent at {}.",
                socket.display()
            ));
        }
        Peer::Foreign => return Err(foreign(socket)),
    }
    stream
        .write_all(&message(key)?)
        .map_err(|e| e.to_string())?;
    let mut len = [0u8; 4];
    stream.read_exact(&mut len).map_err(|e| e.to_string())?;
    let mut reply = vec![0u8; u32::from_be_bytes(len) as usize];
    stream.read_exact(&mut reply).map_err(|e| e.to_string())?;
    match reply.first() {
        Some(&SUCCESS) => Ok(()),
        _ => Err("The SSH agent refused the key. Some agents, such as 1Password's, do not accept keys added from outside: add it in the agent's own app.".into()),
    }
}

#[cfg(not(unix))]
pub fn add(_: &Path, _: &PrivateKey, _: bool) -> Result<(), String> {
    Err("Squadron loads SSH keys on Linux and macOS only.".into())
}

fn foreign(socket: &Path) -> String {
    format!(
        "The SSH agent at {} is not Squadron's own or runs under another account: Squadron does not send it the key.",
        socket.display()
    )
}

pub fn socket() -> Option<PathBuf> {
    OWN_AGENT
        .get()
        .cloned()
        .or_else(|| std::env::var_os("SSH_AUTH_SOCK").map(PathBuf::from))
}

#[cfg(unix)]
pub fn start_own_agent(dir: &Path) {
    if std::env::var_os("SSH_AUTH_SOCK").is_some() {
        return;
    }
    let program = match crate::sudo::system_program("ssh-agent") {
        Ok(program) => program,
        Err(e) => return log::warn!("{e}"),
    };
    let socket = dir.join("ssh-agent.sock");
    let _ = std::fs::create_dir_all(dir);
    let _ = std::fs::remove_file(&socket);
    let Ok(mut child) = std::process::Command::new(program)
        .arg("-D")
        .arg("-a")
        .arg(&socket)
        .env("PATH", crate::sudo::system_path())
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
    else {
        return log::warn!("ssh-agent could not start");
    };
    let start = std::time::Instant::now();
    while !socket.exists() {
        if start.elapsed() > std::time::Duration::from_secs(3)
            || child.try_wait().ok().flatten().is_some()
        {
            let _ = child.kill();
            let _ = child.wait();
            return log::warn!("ssh-agent could not start");
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    *OWN_PROCESS.lock().unwrap() = Some(child);
    let _ = OWN_AGENT.set(socket);
}

#[cfg(unix)]
pub fn stop_own_agent() {
    if let Some(mut child) = OWN_PROCESS.lock().unwrap().take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(not(unix))]
pub fn start_own_agent(_: &Path) {}

#[cfg(not(unix))]
pub fn stop_own_agent() {}

fn expand(path: &str) -> PathBuf {
    match (path.strip_prefix("~/"), std::env::var_os("HOME")) {
        (Some(rest), Some(home)) => PathBuf::from(home).join(rest),
        _ => PathBuf::from(path),
    }
}

#[tauri::command]
pub fn ssh_key_state(path: String) -> Result<&'static str, String> {
    Ok(match read(&expand(&path))? {
        Key::Plain => "plain",
        Key::Encrypted(_) => "encrypted",
    })
}

#[tauri::command]
pub async fn ssh_agent_state() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let socket = socket().ok_or("No SSH agent is running.")?;
        let state = match peer(&socket)? {
            Peer::Verified => "verified",
            Peer::Unverified => "unverified",
            Peer::Foreign => return Err(foreign(&socket)),
        };
        Ok(serde_json::json!({ "socket": socket, "state": state }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ssh_add_key(
    path: String,
    passphrase: String,
    trust: Option<bool>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Key::Encrypted(key) = read(&expand(&path))? else {
            return Ok(());
        };
        let key = unlock(&key, &passphrase).ok_or(WRONG)?;
        let socket = socket().ok_or("No SSH agent is running.")?;
        add(&socket, &key, trust.unwrap_or(false))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn loads_a_key_with_a_passphrase_into_an_agent() {
        let dir = std::env::temp_dir().join(format!("squadron-ssh-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("agent.sock");
        let mut agent = Command::new(crate::sudo::system_program("ssh-agent").unwrap())
            .arg("-D")
            .arg("-a")
            .arg(&socket)
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        while !socket.exists() {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        for kind in ["ed25519", "rsa", "ecdsa"] {
            let file = dir.join(format!("id_{kind}"));
            let made = Command::new("ssh-keygen")
                .args([
                    "-q",
                    "-t",
                    kind,
                    "-N",
                    "correct horse",
                    "-C",
                    &format!("test-{kind}"),
                    "-f",
                ])
                .arg(&file)
                .status()
                .unwrap();
            assert!(made.success());
            let Key::Encrypted(key) = read(&file).unwrap() else {
                panic!("the key should be encrypted")
            };
            assert!(unlock(&key, "wrong").is_none());
            add(&socket, &unlock(&key, "correct horse").unwrap(), true).unwrap();
        }
        let listed = Command::new("ssh-add")
            .arg("-l")
            .env("SSH_AUTH_SOCK", &socket)
            .output()
            .unwrap();
        let _ = agent.kill();
        let _ = agent.wait();
        let _ = std::fs::remove_dir_all(&dir);
        let listed = String::from_utf8_lossy(&listed.stdout);
        for kind in ["ED25519", "RSA", "ECDSA"] {
            assert!(
                listed.contains(&format!("test-{} ({kind})", kind.to_lowercase())),
                "{listed}"
            );
        }
    }

    #[test]
    fn sends_keys_only_to_a_verified_agent() {
        let dir = std::env::temp_dir().join(format!("squadron-peer-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("listener.sock");
        let _listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
        let stream = std::os::unix::net::UnixStream::connect(&socket).unwrap();
        let me = std::process::id();
        let nobody = unsafe { libc::geteuid() } + 1;
        assert_eq!(judge(&stream, None, nobody), Peer::Unverified);
        assert_eq!(judge(&stream, Some(me), nobody), Peer::Verified);
        assert_eq!(judge(&stream, Some(me + 1), nobody), Peer::Foreign);
        // Run as root (act), the root-owned test binary is a verified peer and add would wait forever for a reply.
        if judge(&stream, None, 0) == Peer::Unverified {
            let file = dir.join("id_plain");
            let made = Command::new("ssh-keygen")
                .args(["-q", "-t", "ed25519", "-N", "", "-f"])
                .arg(&file)
                .status()
                .unwrap();
            assert!(made.success());
            let key = PrivateKey::from_openssh(std::fs::read_to_string(&file).unwrap()).unwrap();
            let refused = add(&socket, &key, false).unwrap_err();
            assert!(refused.contains("cannot check"), "{refused}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
