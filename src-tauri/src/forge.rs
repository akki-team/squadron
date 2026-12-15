use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Pull {
    pub host: String,
    pub number: u64,
    pub title: String,
    pub description: String,
    pub url: String,
    pub state: String,
    pub draft: bool,
    pub approvals: u32,
    pub changes_requested: bool,
    pub comments: u32,
    pub checks: Option<String>,
    pub branch: String,
    pub base: String,
    pub head: String,
    pub author: String,
    pub author_avatar: String,
    pub updated: String,
    pub reviewed: Option<String>,
    pub reviewed_head: Option<String>,
    pub reviewed_at: Option<String>,
    pub head_at: Option<String>,
    pub reviewers: Vec<Reviewer>,
    pub conflicts: bool,
    pub mergeable: bool,
    pub merge_methods: Vec<String>,
    pub delete_branch: Option<bool>,
    pub delete_branch_settable: bool,
    pub branch_protected: bool,
    pub auto_merge: bool,
}

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Reviewer {
    pub id: String,
    pub name: String,
    pub avatar: String,
    pub verdict: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Lists {
    pub review: Vec<Pull>,
    pub mine: Vec<Pull>,
    pub others: Vec<Pull>,
}

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Person {
    pub id: String,
    pub login: String,
    pub name: String,
    pub avatar: String,
}

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Remark {
    pub id: String,
    pub author: String,
    pub avatar: String,
    pub body: String,
    pub path: Option<String>,
    pub line: Option<u32>,
    pub removed: bool,
    pub reply_to: Option<String>,
    pub at: String,
    pub kind: String,
    pub resolved: Option<bool>,
    pub commit: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Draft {
    pub path: String,
    pub line: u32,
    pub removed: bool,
    pub body: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Posted {
    pub done: usize,
    pub said: bool,
    pub error: Option<String>,
}

pub(crate) fn client() -> reqwest::Client {
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::new()
}

const SERVICE: &str = if cfg!(debug_assertions) {
    "squadron-dev"
} else {
    "squadron"
};

fn entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

const KEYRING_BUSY: &str = "The system keyring is waiting to be unlocked.";
const VAULT: &str = "vault";

trait Store {
    fn get(&self, name: &str) -> Result<Option<String>, String>;
    fn set(&self, name: &str, value: Option<&str>) -> Result<(), String>;
}

struct Keyring;

impl Store for Keyring {
    fn get(&self, name: &str) -> Result<Option<String>, String> {
        blocking_in_place(|| match entry(name)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        })
    }

    #[cfg(target_os = "macos")]
    fn set(&self, name: &str, value: Option<&str>) -> Result<(), String> {
        use security_framework::passwords::{delete_generic_password, set_generic_password};
        blocking_in_place(|| {
            match value {
                Some(value) => set_generic_password(SERVICE, name, value.as_bytes()),
                None => match delete_generic_password(SERVICE, name) {
                    Err(e) if e.code() == security_framework_sys::base::errSecItemNotFound => {
                        Ok(())
                    }
                    done => done,
                },
            }
            .map_err(|e| e.to_string())
        })
    }

    #[cfg(not(target_os = "macos"))]
    fn set(&self, name: &str, value: Option<&str>) -> Result<(), String> {
        blocking_in_place(|| {
            let entry = entry(name)?;
            match value {
                Some(value) => entry.set_password(value).map_err(|e| e.to_string()),
                None => match entry.delete_credential() {
                    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                    Err(e) => Err(e.to_string()),
                },
            }
        })
    }
}

struct State {
    secrets: Option<BTreeMap<String, String>>,
    probed: BTreeSet<String>,
}

struct Vault {
    single: bool,
    state: Mutex<State>,
    io: Mutex<()>,
}

static SECRETS: Vault = Vault::new(cfg!(target_os = "macos"));

impl Vault {
    const fn new(single: bool) -> Self {
        Vault {
            single,
            state: Mutex::new(State {
                secrets: None,
                probed: BTreeSet::new(),
            }),
            io: Mutex::new(()),
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn cached(&self, user: &str) -> Option<Option<String>> {
        let state = self.state();
        if let Some(secret) = state.secrets.as_ref()?.get(user) {
            return Some(Some(secret.clone()));
        }
        state.probed.contains(user).then_some(None)
    }

    fn io(&self) -> Result<MutexGuard<'_, ()>, String> {
        let started = std::time::Instant::now();
        loop {
            match self.io.try_lock() {
                Ok(guard) => return Ok(guard),
                Err(std::sync::TryLockError::Poisoned(e)) => return Ok(e.into_inner()),
                Err(_) if started.elapsed() > std::time::Duration::from_secs(2) => {
                    return Err(KEYRING_BUSY.into());
                }
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(50)),
            }
        }
    }

    fn secrets(&self, store: &dyn Store) -> Result<BTreeMap<String, String>, String> {
        if let Some(secrets) = self.state().secrets.clone() {
            return Ok(secrets);
        }
        let found = match self.single {
            true => store.get(VAULT)?,
            false => None,
        };
        let secrets = match found {
            Some(json) => serde_json::from_str(&json).map_err(|e| e.to_string())?,
            None => BTreeMap::new(),
        };
        self.state().secrets = Some(secrets.clone());
        Ok(secrets)
    }

    fn save(&self, store: &dyn Store, secrets: &BTreeMap<String, String>) -> Result<(), String> {
        let json = serde_json::to_string(secrets).map_err(|e| e.to_string())?;
        store.set(VAULT, Some(&json))
    }

    fn read(&self, store: &dyn Store, user: &str) -> Result<Option<String>, String> {
        if let Some(found) = self.cached(user) {
            return Ok(found);
        }
        let _io = self.io()?;
        let mut secrets = self.secrets(store)?;
        if let Some(found) = secrets.get(user) {
            return Ok(Some(found.clone()));
        }
        if self.state().probed.contains(user) {
            return Ok(None);
        }
        let own = store.get(user)?;
        if let Some(secret) = &own {
            secrets.insert(user.into(), secret.clone());
            if self.single {
                self.save(store, &secrets)?;
                let _ = store.set(user, None);
            }
            self.state().secrets = Some(secrets);
        }
        self.state().probed.insert(user.into());
        Ok(own)
    }

    fn write(&self, store: &dyn Store, user: &str, secret: Option<&str>) -> Result<(), String> {
        let _io = self.io()?;
        let mut secrets = self.secrets(store)?;
        let known = self.state().probed.contains(user);
        if secrets.get(user).map(String::as_str) != secret || !(known || self.single) {
            match secret {
                Some(secret) => secrets.insert(user.into(), secret.into()),
                None => secrets.remove(user),
            };
            if self.single {
                self.save(store, &secrets)?;
            } else {
                store.set(user, secret)?;
            }
            self.state().secrets = Some(secrets);
        }
        if !known {
            self.state().probed.insert(user.into());
            if self.single {
                let _ = store.set(user, None);
            }
        }
        Ok(())
    }
}

fn blocking_in_place<T>(f: impl FnOnce() -> T) -> T {
    match tokio::runtime::Handle::try_current().map(|h| h.runtime_flavor()) {
        Ok(tokio::runtime::RuntimeFlavor::MultiThread) => tokio::task::block_in_place(f),
        _ => f(),
    }
}

pub(crate) fn read_secret(user: &str) -> Result<Option<String>, String> {
    SECRETS.read(&Keyring, user)
}

pub(crate) fn write_secret(user: &str, secret: Option<&str>) -> Result<(), String> {
    SECRETS.write(&Keyring, user, secret)
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Linked {
    pub repo: String,
    pub pull: Pull,
    pub additions: Option<u64>,
    pub deletions: Option<u64>,
    pub files: Option<u64>,
    pub project: Option<PathBuf>,
}

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Run {
    pub host: String,
    pub id: String,
    pub number: u64,
    pub name: String,
    pub title: String,
    pub event: String,
    pub branch: String,
    pub status: String,
    pub url: String,
    pub started: String,
    pub finished: Option<String>,
    pub author: String,
    pub author_avatar: String,
    pub pull: Option<u64>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git;
    use std::path::Path;

    #[test]
    #[ignore = "fetches the Fileas repository"]
    fn real_pull_request_diff_matches_the_forge() {
        let dir = Path::new("/home/jgrasp/Projects/Symfony/fileas");
        let pulled =
            git::pull_changes(dir, "feature/FIL-671", "dev/FIL-671", "1094c23e6813", None).unwrap();
        assert_eq!(pulled.changes.files.len(), 60);
        assert_eq!(
            pulled
                .changes
                .files
                .iter()
                .map(|f| f.add.unwrap_or(0))
                .sum::<u32>(),
            2856
        );
        let parent = String::from_utf8(
            std::process::Command::new("git")
                .current_dir(dir)
                .args(["rev-parse", "1094c23e6813~1"])
                .output()
                .unwrap()
                .stdout,
        )
        .unwrap();
        let since = git::pull_changes(
            dir,
            "feature/FIL-671",
            "dev/FIL-671",
            "1094c23e6813",
            Some(parent.trim()),
        )
        .unwrap();
        assert_eq!(since.added, 1);
        assert!(since.changes.files.len() < pulled.changes.files.len());
        let rewritten = git::pull_changes(
            dir,
            "feature/FIL-671",
            "dev/FIL-671",
            "1094c23e6813",
            Some("21782a2a10b2"),
        );
        assert!(rewritten.is_err());
        let by_time = git::pull_changes(
            dir,
            "feature/FIL-671",
            "dev/FIL-671",
            "1094c23e6813",
            Some("2026-10-23T12:00:00Z"),
        )
        .unwrap();
        assert_eq!((by_time.added, by_time.changes.files.len()), (0, 0));
    }

    #[test]
    #[ignore = "uses the system keyring"]
    fn real_keyring_keeps_a_secret() {
        let entry = keyring::Entry::new("squadron", "keyring-check").unwrap();
        entry.set_password("dummy").unwrap();
        assert_eq!(entry.get_password().unwrap(), "dummy");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
    }

    #[derive(Default)]
    struct Memory {
        items: Mutex<BTreeMap<String, String>>,
        reads: Mutex<Vec<String>>,
        writes: Mutex<u32>,
    }

    impl Store for Memory {
        fn get(&self, name: &str) -> Result<Option<String>, String> {
            self.reads.lock().unwrap().push(name.into());
            Ok(self.items.lock().unwrap().get(name).cloned())
        }

        fn set(&self, name: &str, value: Option<&str>) -> Result<(), String> {
            let mut items = self.items.lock().unwrap();
            match value {
                Some(value) => {
                    *self.writes.lock().unwrap() += 1;
                    items.insert(name.into(), value.into())
                }
                None => items.remove(name),
            };
            Ok(())
        }
    }

    fn vault_of(store: &Memory) -> BTreeMap<String, String> {
        serde_json::from_str(&store.items.lock().unwrap()[VAULT]).unwrap()
    }

    fn reads(store: &Memory) -> usize {
        store.reads.lock().unwrap().len()
    }

    #[test]
    fn every_secret_lives_in_one_keyring_item() {
        let store = Memory::default();
        let vault = Vault::new(true);
        vault.write(&store, "dictation", Some("a")).unwrap();
        vault
            .write(&store, "extension.jira.key", Some("b"))
            .unwrap();
        let items = store.items.lock().unwrap().clone();
        assert_eq!(items.keys().collect::<Vec<_>>(), [VAULT]);
        assert_eq!(vault_of(&store).len(), 2);

        let fresh = Vault::new(true);
        let before = reads(&store);
        let read = |user| fresh.read(&store, user).unwrap();
        assert_eq!(read("dictation").as_deref(), Some("a"));
        assert_eq!(read("extension.jira.key").as_deref(), Some("b"));
        assert_eq!(reads(&store), before + 1);

        fresh.write(&store, "dictation", None).unwrap();
        assert_eq!(read("dictation"), None);
        assert_eq!(vault_of(&store).len(), 1);
    }

    #[test]
    fn a_secret_kept_in_its_own_item_moves_into_the_vault_on_first_read() {
        let store = Memory::default();
        store.set("extension.jira.key", Some("old")).unwrap();
        let vault = Vault::new(true);
        let read = |user| vault.read(&store, user).unwrap();
        assert_eq!(read("extension.jira.key").as_deref(), Some("old"));
        assert_eq!(vault_of(&store)["extension.jira.key"], "old");
        let items = store.items.lock().unwrap().clone();
        assert!(!items.contains_key("extension.jira.key"));

        assert_eq!(read("missing"), None);
        let before = reads(&store);
        assert_eq!(read("missing"), None);
        assert_eq!(read("extension.jira.key").as_deref(), Some("old"));
        assert_eq!(reads(&store), before);
    }

    #[test]
    fn clearing_an_absent_secret_rewrites_nothing() {
        let store = Memory::default();
        store.set("bitbucket", Some("old")).unwrap();
        let vault = Vault::new(true);
        vault.write(&store, "bitbucket", None).unwrap();
        vault.write(&store, "gitlab", None).unwrap();
        assert!(store.items.lock().unwrap().is_empty());
        assert_eq!(*store.writes.lock().unwrap(), 1);
    }

    #[test]
    fn outside_macos_each_secret_keeps_its_own_item() {
        let store = Memory::default();
        store.set("bitbucket", Some("old")).unwrap();
        let vault = Vault::new(false);
        vault.write(&store, "bitbucket", None).unwrap();
        vault.write(&store, "dictation", Some("a")).unwrap();
        let items = store.items.lock().unwrap().clone();
        assert_eq!(items.keys().collect::<Vec<_>>(), ["dictation"]);

        let fresh = Vault::new(false);
        let read = |user| fresh.read(&store, user).unwrap();
        assert_eq!(read("dictation").as_deref(), Some("a"));
        assert_eq!(read("bitbucket"), None);
    }

    #[test]
    fn a_read_gives_up_while_another_waits_on_the_keyring_unless_cached() {
        let store = Memory::default();
        let vault = Vault::new(true);
        vault.write(&store, "cached", Some("kept")).unwrap();
        let _waiting = vault.io.lock().unwrap();
        let read = |user| vault.read(&store, user);
        assert_eq!(read("cached").unwrap().as_deref(), Some("kept"));
        assert_eq!(read("uncached").unwrap_err(), KEYRING_BUSY);
    }
}
