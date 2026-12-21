use portable_pty::{ChildKiller, CommandBuilder, PtySize, native_pty_system};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{LazyLock, Mutex, mpsc};
use std::time::{Duration, Instant};

pub const OWN: &str = "claude";
pub const MIN_VERSION: &str = "2.1.345";

const WAIT: Duration = Duration::from_secs(600);
const CANCELLED: &str = "Sign-in cancelled.";
const UNFINISHED: &str = "Claude Code stopped before the end of the sign-in.";
const OTHER_SIGN_INS: [&str; 3] = [
    "CLAUDE_CODE_OAUTH_TOKEN",
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub email: String,
    pub signed_in: u64,
}

#[derive(Default)]
struct Store {
    dir: PathBuf,
    list: Vec<Account>,
    default: Option<String>,
}

static STORE: LazyLock<Mutex<Store>> = LazyLock::new(Default::default);
static SIGNING: Mutex<Option<Box<dyn ChildKiller + Send + Sync>>> = Mutex::new(None);
type Login = (Box<dyn ChildKiller + Send + Sync>, Box<dyn Write + Send>);
static LOGGING_IN: Mutex<Option<Login>> = Mutex::new(None);

impl Store {
    fn file(&self) -> PathBuf {
        self.dir.join("accounts.json")
    }

    fn home(&self, id: &str) -> PathBuf {
        self.dir.join(id)
    }

    fn save(&self) -> Result<(), String> {
        let text = serde_json::to_string_pretty(&self.list).map_err(|e| e.to_string())?;
        let tmp = self.file().with_extension("json.tmp");
        std::fs::write(&tmp, text)
            .and_then(|_| std::fs::rename(&tmp, self.file()))
            .map_err(|e| e.to_string())
    }
}

fn store() -> std::sync::MutexGuard<'static, Store> {
    STORE.lock().unwrap_or_else(|e| e.into_inner())
}

fn secret(id: &str) -> String {
    format!("claude-account:{id}")
}

fn private(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn load(dir: PathBuf) {
    let mut store = store();
    store.dir = dir;
    store.list = std::fs::read_to_string(store.file())
        .ok()
        .and_then(|text| {
            serde_json::from_str(&text)
                .map_err(|e| log::error!("accounts.json is unreadable: {e}"))
                .ok()
        })
        .unwrap_or_default();
}

pub fn set_default(id: Option<&str>) {
    store().default = id.map(String::from);
}

pub fn list() -> Vec<Account> {
    store().list.clone()
}

pub fn valid(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.starts_with(|c: char| c.is_ascii_alphanumeric())
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Makes the command run on the given account; without one, or once it was removed, on the sign-in of Claude Code.
pub fn apply(cmd: &mut Command, id: Option<&str>) -> Result<(), String> {
    let Some((account, home)) = id.and_then(|id| {
        let store = store();
        let account = store.list.iter().find(|a| a.id == id)?.clone();
        Some((account, store.home(id)))
    }) else {
        return Ok(());
    };
    let token = crate::forge::read_secret(&secret(&account.id))?.ok_or_else(|| {
        format!(
            "Failed to authenticate: the token of {} is no longer in the system keyring.",
            account.email
        )
    })?;
    private(&home)?;
    for key in OTHER_SIGN_INS {
        cmd.env_remove(key);
    }
    // Without its own store, Claude Code silently falls back to the ~/.claude sign-in once this token is refused.
    cmd.env("CLAUDE_SECURESTORAGE_CONFIG_DIR", home);
    hand(cmd, &token)
}

pub fn apply_default(cmd: &mut Command) -> Result<(), String> {
    let id = store().default.clone();
    apply(cmd, id.as_deref())
}

/// A Claude Code of Squadron's own, such as the one that names agents, on the default account.
pub fn command(program: &str) -> std::io::Result<Command> {
    let mut cmd = crate::process::command(program);
    apply_default(&mut cmd).map_err(std::io::Error::other)?;
    Ok(cmd)
}

#[cfg(unix)]
fn hand(cmd: &mut Command, token: &str) -> Result<(), String> {
    use std::io::Write;
    use std::os::fd::{AsRawFd, OwnedFd};
    use std::os::unix::process::CommandExt;
    let (reader, mut writer) = std::io::pipe().map_err(|e| e.to_string())?;
    writer
        .write_all(token.as_bytes())
        .map_err(|e| e.to_string())?;
    let reader = OwnedFd::from(reader);
    cmd.env(
        "CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR",
        reader.as_raw_fd().to_string(),
    );
    unsafe {
        cmd.pre_exec(
            move || match libc::fcntl(reader.as_raw_fd(), libc::F_SETFD, 0) {
                -1 => Err(std::io::Error::last_os_error()),
                _ => Ok(()),
            },
        );
    }
    Ok(())
}

#[cfg(not(unix))]
fn hand(_: &mut Command, _: &str) -> Result<(), String> {
    Err("Other Claude accounts are not available on Windows yet.".into())
}

fn plain(bytes: &[u8]) -> String {
    static ESCAPES: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?<>=]*[A-Za-z]").unwrap()
    });
    ESCAPES
        .replace_all(&String::from_utf8_lossy(bytes), " ")
        .into_owned()
}

fn token(bytes: &[u8], ended: bool) -> Option<String> {
    static TOKEN: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"sk-ant-oat\d\d-[A-Za-z0-9_-]{20,}").unwrap());
    let text = plain(bytes);
    let found = TOKEN.find(&text)?;
    (ended || found.end() < text.len()).then(|| found.as_str().to_string())
}

fn sign_in(program: &str, home: &Path) -> Result<String, String> {
    private(home)?;
    let pair = native_pty_system()
        .openpty(PtySize {
            rows: 50,
            cols: 500,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new(program);
    cmd.arg("setup-token");
    cmd.cwd(home);
    cmd.env("TERM", "xterm-256color");
    for (key, value) in crate::process::host_env() {
        match value {
            Some(value) => cmd.env(key, value),
            None => cmd.env_remove(key),
        }
    }
    for key in OTHER_SIGN_INS {
        cmd.env_remove(key);
    }
    cmd.env("CLAUDE_SECURESTORAGE_CONFIG_DIR", home);
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    cancel();
    *SIGNING.lock().unwrap() = Some(child.clone_killer());
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let (sender, output) = mpsc::channel();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        while let Ok(n @ 1..) = reader.read(&mut buf) {
            if sender.send(buf[..n].to_vec()).is_err() {
                break;
            }
        }
    });
    let mut seen = Vec::new();
    let deadline = Instant::now() + WAIT;
    let found = loop {
        match output.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            Ok(bytes) => {
                seen.extend(bytes);
                if let Some(token) = token(&seen, false) {
                    break Ok(token);
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                break Err("The sign-in took too long.".to_string());
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                break token(&seen, true).ok_or_else(|| {
                    match SIGNING.lock().unwrap().is_none() {
                        true => CANCELLED,
                        false => UNFINISHED,
                    }
                    .to_string()
                });
            }
        }
    };
    let _ = child.kill();
    let _ = child.wait();
    found
}

fn link(bytes: &[u8]) -> Option<String> {
    static LINK: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"https://[^\s\x07\x1b]+").unwrap());
    let text = plain(bytes);
    let found = LINK.find(&text)?;
    (found.end() < text.len()).then(|| found.as_str().to_string())
}

fn last_line(bytes: &[u8]) -> Option<String> {
    plain(bytes)
        .lines()
        .map(str::trim)
        .rfind(|l| !l.is_empty() && !l.starts_with("Paste code"))
        .map(str::to_string)
}

fn email(program: &str) -> String {
    crate::process::command(program)
        .args(["auth", "status", "--json"])
        .output()
        .ok()
        .and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok())
        .and_then(|v| v["email"].as_str().map(str::to_string))
        .unwrap_or_default()
}

/// Signs Claude Code's own account in again with `claude auth login`; returns its email.
pub fn login(program: &str, method: &str, on_link: impl Fn(String)) -> Result<String, String> {
    let pair = native_pty_system()
        .openpty(PtySize {
            rows: 50,
            cols: 500,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new(program);
    cmd.args(["auth", "login"]);
    match method {
        "console" => cmd.arg("--console"),
        "sso" => cmd.arg("--sso"),
        _ => {}
    }
    if let Some(home) = std::env::var_os("HOME") {
        cmd.cwd(home);
    }
    cmd.env("TERM", "xterm-256color");
    for (key, value) in crate::process::host_env() {
        match value {
            Some(value) => cmd.env(key, value),
            None => cmd.env_remove(key),
        }
    }
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    cancel_login();
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    *LOGGING_IN.lock().unwrap() = Some((child.clone_killer(), writer));
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let (sender, output) = mpsc::channel();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        while let Ok(n @ 1..) = reader.read(&mut buf) {
            if sender.send(buf[..n].to_vec()).is_err() {
                break;
            }
        }
    });
    let mut seen = Vec::new();
    let mut linked = false;
    let deadline = Instant::now() + WAIT;
    let timed_out = loop {
        match output.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            Ok(bytes) => {
                seen.extend(bytes);
                if !linked && let Some(url) = link(&seen) {
                    linked = true;
                    on_link(url);
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => break true,
            Err(mpsc::RecvTimeoutError::Disconnected) => break false,
        }
    };
    let cancelled = LOGGING_IN.lock().unwrap().take().is_none();
    let _ = child.kill();
    let ok = child.wait().is_ok_and(|s| s.success());
    match () {
        _ if cancelled => Err(CANCELLED.into()),
        _ if timed_out => Err("The sign-in took too long.".into()),
        _ if ok => Ok(email(program)),
        _ => Err(last_line(&seen).unwrap_or_else(|| UNFINISHED.into())),
    }
}

pub fn login_code(code: &str) -> Result<(), String> {
    let code = code.trim();
    let mut login = LOGGING_IN.lock().unwrap();
    let (_, writer) = login.as_mut().ok_or(UNFINISHED)?;
    writer
        .write_all(format!("{code}\r").as_bytes())
        .and_then(|_| writer.flush())
        .map_err(|e| e.to_string())
}

pub fn cancel_login() {
    if let Some((mut killer, _)) = LOGGING_IN.lock().unwrap().take() {
        let _ = killer.kill();
    }
}

pub fn cancel() {
    if let Some(mut signing) = SIGNING.lock().unwrap().take() {
        let _ = signing.kill();
    }
}

fn recent(version: &str) -> bool {
    let parts = |v: &str| -> Vec<u32> {
        v.split_whitespace()
            .next()
            .unwrap_or_default()
            .split('.')
            .map(|n| n.parse().unwrap_or(0))
            .collect()
    };
    parts(version) >= parts(MIN_VERSION)
}

/// Signs an account in with `claude setup-token`; the same email again renews its token.
pub fn add(program: &str, email: &str) -> Result<Account, String> {
    let email = email.trim();
    if !email.contains('@') || email.len() > 200 || email.contains(char::is_whitespace) {
        return Err("Enter the email of the account.".into());
    }
    let output = crate::process::command(program)
        .arg("--version")
        .output()
        .map_err(|e| e.to_string())?;
    if !recent(&String::from_utf8_lossy(&output.stdout)) {
        return Err(format!(
            "Other accounts need Claude Code {MIN_VERSION} or later."
        ));
    }
    let (id, home) = {
        let store = store();
        let id = store
            .list
            .iter()
            .find(|a| a.email.eq_ignore_ascii_case(email))
            .map_or_else(|| uuid::Uuid::new_v4().to_string(), |a| a.id.clone());
        (id.clone(), store.home(&id))
    };
    let known = home.exists();
    let kept = sign_in(program, &home)
        .and_then(|token| crate::forge::write_secret(&secret(&id), Some(&token)));
    if let Err(e) = kept {
        if !known {
            let _ = std::fs::remove_dir_all(&home);
        }
        return Err(e);
    }
    let account = Account {
        id: id.clone(),
        email: email.into(),
        signed_in: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64),
    };
    let mut store = store();
    match store.list.iter_mut().find(|a| a.id == id) {
        Some(known) => *known = account.clone(),
        None => store.list.push(account.clone()),
    }
    store.save()?;
    Ok(account)
}

pub fn remove(id: &str) -> Result<(), String> {
    let mut store = store();
    if !store.list.iter().any(|a| a.id == id) {
        return Ok(());
    }
    crate::forge::write_secret(&secret(id), None)?;
    store.list.retain(|a| a.id != id);
    let _ = std::fs::remove_dir_all(store.home(id));
    store.save()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_sign_in_link_once_its_line_ends() {
        let start = b"Opening browser to sign in\xe2\x80\xa6\r\nIf the browser didn't open, visit:\r\n\x1b]8;;https://claude.ai/oauth/authorize?code=true&state=ab\x07https://claude.ai/oauth/authorize?code=true&sta";
        assert_eq!(link(start), None);
        let mut whole = start.to_vec();
        whole.extend(b"te=ab\x1b]8;;\x07\r\nPaste code here if prompted > ");
        assert_eq!(
            link(&whole).as_deref(),
            Some("https://claude.ai/oauth/authorize?code=true&state=ab")
        );
        assert_eq!(
            last_line(&whole).as_deref(),
            Some("https://claude.ai/oauth/authorize?code=true&state=ab")
        );
    }

    #[test]
    fn finds_the_token_once_it_is_whole() {
        let start = b"\x1b[2J\x1b[1;32mYour OAuth token:\x1b[0m\r\n\x1b[33msk-ant-oat01-abcdefghij";
        assert_eq!(token(start, false), None);
        let mut whole = start.to_vec();
        whole.extend(b"KLMNOP_qrst-uv\x1b[0m\r\nStore it");
        assert_eq!(
            token(&whole, false).as_deref(),
            Some("sk-ant-oat01-abcdefghijKLMNOP_qrst-uv")
        );
        assert_eq!(token(b"Opening browser to sign in", true), None);
    }

    #[test]
    fn compares_versions_by_number() {
        assert!(recent("2.1.345 (Claude Code)"));
        assert!(recent("2.2.0"));
        assert!(!recent("2.1.99"));
        assert!(!recent(""));
    }

    #[test]
    fn refuses_an_id_that_leaves_the_folder() {
        assert!(valid(OWN));
        assert!(valid("6f2c2f9e-1b1c-4c0e-9d0e-3c0b6f7d1a11"));
        assert!(!valid("../x"));
        assert!(!valid("--x"));
        assert!(!valid(""));
    }

    #[cfg(unix)]
    #[test]
    fn hands_the_token_on_a_descriptor_only() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args([
            "-c",
            r#"cat /dev/fd/"$CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR"; env"#,
        ]);
        hand(&mut cmd, "sk-ant-oat01-test").unwrap();
        let out = String::from_utf8(cmd.output().unwrap().stdout).unwrap();
        assert!(out.starts_with("sk-ant-oat01-test"));
        assert_eq!(out.matches("sk-ant-oat01-test").count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn signs_in_through_a_terminal() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("squadron-sign-in-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let program = dir.join("claude");
        std::fs::write(
            &program,
            "#!/bin/sh\ntest -t 1 || exit 1\necho 'Opening browser'\nsleep 0.2\nprintf '\\033[33msk-ant-oat01-abcdefghijklmnopqrstuvwx\\033[0m\\n'\nsleep 30\n",
        )
        .unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let started = Instant::now();
        assert_eq!(
            sign_in(program.to_str().unwrap(), &dir.join("home")).unwrap(),
            "sk-ant-oat01-abcdefghijklmnopqrstuvwx"
        );
        assert!(started.elapsed() < Duration::from_secs(10));
        std::fs::write(&program, "#!/bin/sh\necho nothing\n").unwrap();
        assert_eq!(
            sign_in(program.to_str().unwrap(), &dir.join("home")),
            Err(UNFINISHED.into())
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_unknown_account_changes_nothing() {
        let mut cmd = Command::new("claude");
        apply(&mut cmd, Some("gone")).unwrap();
        apply(&mut cmd, Some(OWN)).unwrap();
        apply(&mut cmd, None).unwrap();
        assert_eq!(cmd.get_envs().count(), 0);
    }
}
