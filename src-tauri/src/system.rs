use serde::Serialize;
use std::collections::HashMap;
#[cfg(not(target_os = "macos"))]
use std::fs;
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Serialize, Debug, PartialEq)]
pub struct Load {
    pub cpu: f64,
    pub used: u64,
    pub total: u64,
}

#[cfg(not(target_os = "macos"))]
#[derive(Default)]
pub struct Cpu(Mutex<Option<(u64, u64)>>);

#[cfg(target_os = "macos")]
pub struct Cpu(Mutex<sysinfo::System>);

#[cfg(target_os = "macos")]
impl Default for Cpu {
    fn default() -> Self {
        Self(Mutex::new(sysinfo::System::new()))
    }
}

#[cfg(target_os = "macos")]
impl Cpu {
    pub fn load(&self) -> Option<Load> {
        let mut system = self.0.lock().unwrap();
        system.refresh_cpu_usage();
        system.refresh_memory();
        Some(Load {
            cpu: system.global_cpu_usage() as f64,
            used: system.used_memory(),
            total: system.total_memory(),
        })
    }
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn ticks(stat: &str) -> Option<(u64, u64)> {
    let fields: Vec<u64> = stat
        .lines()
        .next()?
        .strip_prefix("cpu ")?
        .split_whitespace()
        .filter_map(|n| n.parse().ok())
        .collect();
    let idle = fields.get(3)? + fields.get(4).unwrap_or(&0);
    Some((idle, fields.iter().take(8).sum()))
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
fn kib(meminfo: &str, key: &str) -> Option<u64> {
    meminfo
        .lines()
        .find_map(|l| l.strip_prefix(key))?
        .split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()
        .map(|k| k * 1024)
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn memory(meminfo: &str) -> Option<(u64, u64)> {
    let total = kib(meminfo, "MemTotal:")?;
    Some((total - kib(meminfo, "MemAvailable:")?, total))
}

#[cfg(not(target_os = "macos"))]
impl Cpu {
    pub fn load(&self) -> Option<Load> {
        let (idle, all) = ticks(&fs::read_to_string("/proc/stat").ok()?)?;
        let (used, total) = memory(&fs::read_to_string("/proc/meminfo").ok()?)?;
        let previous = self.0.lock().unwrap().replace((idle, all));
        let cpu = previous
            .filter(|(_, before)| all > *before)
            .map(|(idle0, all0)| 100.0 * (1.0 - (idle - idle0) as f64 / (all - all0) as f64))
            .unwrap_or(0.0);
        Some(Load { cpu, used, total })
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Process {
    pub pid: u32,
    pub name: String,
    pub cpu: f64,
    pub memory: u64,
    pub agent: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct Processes {
    pub cores: Vec<f64>,
    pub used: u64,
    pub total: u64,
    pub cache: u64,
    pub agents: u64,
    pub processes: Vec<Process>,
}

const SHOWN: usize = 8;
const STALE: Duration = Duration::from_secs(5);
const FIRST_GAP: Duration = Duration::from_millis(300);

fn owner<'a>(
    pid: u32,
    parents: &HashMap<u32, u32>,
    agents: &'a HashMap<u32, String>,
) -> Option<&'a String> {
    let mut at = pid;
    for _ in 0..64 {
        if let Some(agent) = agents.get(&at) {
            return Some(agent);
        }
        at = *parents.get(&at).filter(|p| **p != at)?;
    }
    None
}

fn summarize(
    mut all: Vec<Process>,
    parents: &HashMap<u32, u32>,
    agents: &HashMap<u32, String>,
    cores: Vec<f64>,
    (used, total, cache): (u64, u64, u64),
) -> Processes {
    for p in &mut all {
        p.agent = owner(p.pid, parents, agents).cloned();
    }
    let agents = all
        .iter()
        .filter(|p| p.agent.is_some())
        .map(|p| p.memory)
        .sum();
    all.sort_by(|a, b| b.cpu.total_cmp(&a.cpu));
    let mut processes: Vec<Process> = all.drain(..SHOWN.min(all.len())).collect();
    all.sort_by_key(|p| std::cmp::Reverse(p.memory));
    processes.extend(all.into_iter().take(SHOWN));
    Processes {
        cores,
        used,
        total,
        cache,
        agents,
        processes,
    }
}

#[cfg(target_os = "linux")]
pub fn cores(stat: &str) -> Vec<(u64, u64)> {
    stat.lines()
        .take_while(|l| l.starts_with("cpu"))
        .filter_map(|l| {
            let fields: Vec<u64> = l
                .split_whitespace()
                .skip(1)
                .filter_map(|n| n.parse().ok())
                .collect();
            Some((
                fields.get(3)? + fields.get(4).unwrap_or(&0),
                fields.iter().take(8).sum(),
            ))
        })
        .collect()
}

#[cfg(target_os = "linux")]
pub fn stat_of(stat: &str) -> Option<Stat> {
    let (head, rest) = stat.rsplit_once(')')?;
    let name = head.split_once('(')?.1.to_string();
    let fields: Vec<&str> = rest.split_whitespace().collect();
    let num = |i: usize| fields.get(i)?.parse::<u64>().ok();
    Some((name, num(1)? as u32, num(11)? + num(12)?, num(21)?))
}

#[cfg(target_os = "linux")]
pub fn command_name(cmdline: &str) -> Option<String> {
    let program = cmdline.split('\0').next()?.split(" -").next()?;
    let name = program.rsplit('/').next()?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

#[cfg(target_os = "linux")]
#[derive(Default)]
pub struct Sampler(Mutex<Option<Previous>>);

#[cfg(target_os = "linux")]
type Ticks = Vec<(u64, u64)>;

#[cfg(target_os = "linux")]
type Previous = (Instant, Ticks, HashMap<u32, u64>);

#[cfg(target_os = "linux")]
type Stat = (String, u32, u64, u64);

#[cfg(target_os = "linux")]
impl Sampler {
    fn sample() -> Option<(Ticks, HashMap<u32, Stat>)> {
        let cores = cores(&fs::read_to_string("/proc/stat").ok()?);
        let procs = fs::read_dir("/proc")
            .ok()?
            .flatten()
            .filter_map(|e| {
                let pid = e.file_name().to_str()?.parse::<u32>().ok()?;
                Some((
                    pid,
                    stat_of(&fs::read_to_string(e.path().join("stat")).ok()?)?,
                ))
            })
            .collect();
        Some((cores, procs))
    }

    pub fn processes(&self, agents: &HashMap<u32, String>) -> Option<Processes> {
        let mut last = self.0.lock().unwrap();
        if last.as_ref().is_none_or(|(at, ..)| at.elapsed() > STALE) {
            let (cores, procs) = Self::sample()?;
            *last = Some((
                Instant::now(),
                cores,
                procs.into_iter().map(|(pid, p)| (pid, p.2)).collect(),
            ));
            std::thread::sleep(FIRST_GAP);
        }
        let (cores, procs) = Self::sample()?;
        let (_, before, ticks) = last.replace((
            Instant::now(),
            cores.clone(),
            procs.iter().map(|(pid, p)| (*pid, p.2)).collect(),
        ))?;
        let delta = |i: usize| -> (u64, u64) {
            let (idle, all) = cores[i];
            let (idle0, all0) = before.get(i).copied().unwrap_or((idle, all));
            (idle.saturating_sub(idle0), all.saturating_sub(all0))
        };
        let elapsed = delta(0).1.max(1) as f64;
        let usage = (1..cores.len())
            .map(|i| {
                let (idle, all) = delta(i);
                if all == 0 {
                    0.0
                } else {
                    100.0 * (1.0 - idle as f64 / all as f64)
                }
            })
            .collect();
        let page = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(1) as u64;
        let parents = procs.iter().map(|(pid, p)| (*pid, p.1)).collect();
        let all = procs
            .into_iter()
            .map(|(pid, (name, _, used, rss))| Process {
                pid,
                name,
                cpu: 100.0 * used.saturating_sub(*ticks.get(&pid).unwrap_or(&used)) as f64
                    / elapsed,
                memory: rss * page,
                agent: None,
            })
            .collect();
        let meminfo = fs::read_to_string("/proc/meminfo").ok()?;
        let (used, total) = memory(&meminfo)?;
        let free = kib(&meminfo, "MemFree:")?;
        let cache = (total - used).saturating_sub(free);
        let mut out = summarize(all, &parents, agents, usage, (used, total, cache));
        for p in &mut out.processes {
            let cmdline = fs::read_to_string(format!("/proc/{}/cmdline", p.pid));
            if let Some(name) = cmdline.ok().and_then(|c| command_name(&c)) {
                p.name = name;
            }
        }
        Some(out)
    }
}

#[cfg(target_os = "linux")]
pub fn own_memory() -> (Option<u64>, Option<u64>) {
    let page = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(1) as u64;
    let procs: HashMap<u32, Stat> = fs::read_dir("/proc")
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let pid = e.file_name().to_str()?.parse::<u32>().ok()?;
            Some((
                pid,
                stat_of(&fs::read_to_string(e.path().join("stat")).ok()?)?,
            ))
        })
        .collect();
    let me = std::process::id();
    let mine = |mut pid: u32| {
        for _ in 0..8 {
            match procs.get(&pid).map(|p| p.1) {
                Some(parent) if parent == me => return true,
                Some(parent) => pid = parent,
                None => return false,
            }
        }
        false
    };
    let pages: Vec<u64> = procs
        .iter()
        .filter(|(pid, p)| p.0.to_lowercase().contains("webkit") && mine(**pid))
        .map(|(_, p)| p.3 * page)
        .collect();
    (
        procs.get(&me).map(|p| p.3 * page),
        (!pages.is_empty()).then(|| pages.iter().sum()),
    )
}

#[cfg(target_os = "macos")]
pub fn own_memory() -> (Option<u64>, Option<u64>) {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let me = Pid::from_u32(std::process::id());
    let mut system = System::new();
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[me]),
        true,
        ProcessRefreshKind::nothing().with_memory(),
    );
    (system.process(me).map(|p| p.memory()), None)
}

#[cfg(windows)]
pub fn own_memory() -> (Option<u64>, Option<u64>) {
    (None, None)
}

#[cfg(target_os = "macos")]
pub struct Sampler(Mutex<(sysinfo::System, Option<Instant>)>);

#[cfg(target_os = "macos")]
impl Default for Sampler {
    fn default() -> Self {
        Self(Mutex::new((sysinfo::System::new(), None)))
    }
}

#[cfg(target_os = "macos")]
impl Sampler {
    pub fn processes(&self, agents: &HashMap<u32, String>) -> Option<Processes> {
        use sysinfo::{ProcessRefreshKind, ProcessesToUpdate};
        let mut last = self.0.lock().unwrap();
        let (system, at) = &mut *last;
        let refresh = |system: &mut sysinfo::System| {
            system.refresh_cpu_usage();
            system.refresh_memory();
            system.refresh_processes_specifics(
                ProcessesToUpdate::All,
                true,
                ProcessRefreshKind::nothing().with_cpu().with_memory(),
            );
        };
        if at.is_none_or(|t| t.elapsed() > STALE) {
            refresh(system);
            std::thread::sleep(FIRST_GAP.max(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL));
        }
        refresh(system);
        *at = Some(Instant::now());
        let count = system.cpus().len().max(1) as f64;
        let cores = system.cpus().iter().map(|c| c.cpu_usage() as f64).collect();
        let parents = system
            .processes()
            .iter()
            .filter_map(|(pid, p)| Some((pid.as_u32(), p.parent()?.as_u32())))
            .collect();
        let all = system
            .processes()
            .iter()
            .map(|(pid, p)| Process {
                pid: pid.as_u32(),
                name: p.name().to_string_lossy().into_owned(),
                cpu: p.cpu_usage() as f64 / count,
                memory: p.memory(),
                agent: None,
            })
            .collect();
        let (used, total) = (system.used_memory(), system.total_memory());
        let cache = system
            .available_memory()
            .saturating_sub(system.free_memory());
        Some(summarize(
            all,
            &parents,
            agents,
            cores,
            (used, total, cache),
        ))
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
#[derive(Default)]
pub struct Sampler;

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
impl Sampler {
    pub fn processes(&self, _agents: &HashMap<u32, String>) -> Option<Processes> {
        None
    }
}

#[cfg(target_os = "linux")]
pub fn package_manager_busy() -> bool {
    use std::os::unix::fs::MetadataExt;
    if std::env::var_os("APPIMAGE").is_some() {
        return false;
    }
    let Ok(locks) = fs::read_to_string("/proc/locks") else {
        return false;
    };
    ["/var/lib/dpkg/lock-frontend", "/var/lib/dpkg/lock"]
        .iter()
        .filter_map(|path| fs::metadata(path).ok())
        .any(|m| locked(&locks, m.dev(), m.ino()))
}

#[cfg(not(target_os = "linux"))]
pub fn package_manager_busy() -> bool {
    false
}

#[cfg(target_os = "linux")]
fn locked(locks: &str, dev: u64, ino: u64) -> bool {
    let id = format!(
        "{:02x}:{:02x}:{ino}",
        libc::major(dev as _),
        libc::minor(dev as _)
    );
    locks
        .lines()
        .filter_map(|l| l.split_whitespace().nth(5))
        .any(|file| file == id)
}

#[derive(Debug, PartialEq)]
pub enum TitleBarAction {
    Maximize,
    Minimize,
    Nothing,
}

pub fn title_bar_action(pref: Option<&str>) -> TitleBarAction {
    match pref.map(str::trim) {
        Some("Minimize") => TitleBarAction::Minimize,
        Some("None") => TitleBarAction::Nothing,
        _ => TitleBarAction::Maximize,
    }
}

#[cfg(target_os = "macos")]
pub fn title_bar_pref() -> Option<String> {
    let out = std::process::Command::new("/usr/bin/defaults")
        .args(["read", "-g", "AppleActionOnDoubleClick"])
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(not(target_os = "macos"))]
pub fn title_bar_pref() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_the_title_bar_double_click_setting() {
        assert_eq!(
            title_bar_action(Some("Minimize\n")),
            TitleBarAction::Minimize
        );
        assert_eq!(title_bar_action(Some("None\n")), TitleBarAction::Nothing);
        assert_eq!(
            title_bar_action(Some("Maximize\n")),
            TitleBarAction::Maximize
        );
        assert_eq!(title_bar_action(Some("Fill\n")), TitleBarAction::Maximize);
        assert_eq!(title_bar_action(None), TitleBarAction::Maximize);
    }

    #[test]
    fn reads_cpu_ticks_and_memory_from_proc() {
        let stat = "cpu  100 5 50 800 20 0 5 0 0 0\ncpu0 1 2 3 4\n";
        assert_eq!(ticks(stat), Some((820, 980)));
        let meminfo =
            "MemTotal:       32000000 kB\nMemFree:  1000 kB\nMemAvailable:   12000000 kB\n";
        assert_eq!(memory(meminfo), Some((20000000 * 1024, 32000000 * 1024)));
        assert_eq!(ticks("intr 1 2"), None);
    }

    #[test]
    fn measures_the_real_machine() {
        let cpu = Cpu::default();
        cpu.load().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(100));
        let load = cpu.load().unwrap();
        assert!((0.0..=100.0).contains(&load.cpu));
        assert!(load.used > 0 && load.used < load.total);
    }

    #[test]
    fn credits_each_process_to_the_agent_that_started_it() {
        let parents = HashMap::from([(10, 1), (11, 10), (12, 11), (20, 1)]);
        let agents = HashMap::from([(10, "a".to_string())]);
        assert_eq!(owner(12, &parents, &agents), Some(&"a".to_string()));
        assert_eq!(owner(20, &parents, &agents), None);
        assert_eq!(owner(1, &parents, &agents), None);
        let process = |pid, cpu, memory| Process {
            pid,
            name: String::new(),
            cpu,
            memory,
            agent: None,
        };
        let all = (1..=20)
            .map(|pid| {
                process(
                    pid,
                    pid as f64,
                    if pid == 11 { 1000 } else { 100 - pid as u64 },
                )
            })
            .collect();
        let out = summarize(all, &parents, &agents, vec![], (0, 0, 0));
        assert_eq!(out.processes.len(), 16);
        assert_eq!(out.processes[0].pid, 20);
        assert_eq!(out.processes[8].pid, 11);
        assert_eq!(out.agents, 90 + 1000 + 88);
        assert_eq!(
            out.processes
                .iter()
                .find(|p| p.pid == 11)
                .unwrap()
                .agent
                .as_deref(),
            Some("a")
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn reads_cores_and_process_stats_from_proc() {
        let stat = "cpu  100 5 50 800 20 0 5 0 0 0\ncpu0 60 0 20 400 10 0 0 0\ncpu1 40 5 30 400 10 0 5 0\nintr 1 2\n";
        assert_eq!(cores(stat), vec![(820, 980), (410, 490), (410, 490)]);
        let line = "4242 (Web Content (1)) S 1877 4242 1877 0 -1 4194560 100 0 0 0 250 50 0 0 20 0 30 0 900 2000000 3000 18446744073709551615";
        assert_eq!(
            stat_of(line),
            Some(("Web Content (1)".into(), 1877, 300, 3000))
        );
        assert_eq!(
            command_name("/opt/zen/zen\0-contentproc\0").as_deref(),
            Some("zen")
        );
        assert_eq!(
            command_name("/opt/google/chrome/chrome --type=renderer").as_deref(),
            Some("chrome")
        );
        assert_eq!(command_name(""), None);
    }

    #[cfg(any(target_os = "linux", target_os = "macos"))]
    #[test]
    fn samples_the_real_machine() {
        let out = Sampler::default().processes(&HashMap::new()).unwrap();
        assert!(!out.cores.is_empty());
        assert_eq!(out.processes.len(), 16);
        assert!(out.processes.iter().all(|p| (0.0..=100.0).contains(&p.cpu)));
        assert!(out.used > 0 && out.used + out.cache <= out.total);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn finds_the_file_in_the_kernel_locks() {
        let dev = libc::makedev(259, 1);
        let locks = "1: POSIX  ADVISORY  WRITE 14024 103:01:4207979 0 EOF\n2: FLOCK  ADVISORY  WRITE 2793 103:03:6059362 0 EOF\n";
        assert!(locked(locks, dev, 4207979));
        assert!(!locked(locks, dev, 6059362));
        assert!(!locked(locks, libc::makedev(259, 3), 4207979));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn sees_a_lock_held_on_the_machine() {
        use std::os::unix::fs::MetadataExt;
        use std::os::unix::io::AsRawFd;
        let path = std::env::temp_dir().join(format!("squadron-lock-{}", std::process::id()));
        let file = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(&path)
            .unwrap();
        let meta = file.metadata().unwrap();
        let read = || fs::read_to_string("/proc/locks").unwrap();
        assert!(!locked(&read(), meta.dev(), meta.ino()));
        let mut lock: libc::flock = unsafe { std::mem::zeroed() };
        lock.l_type = libc::F_WRLCK as _;
        assert_eq!(
            unsafe { libc::fcntl(file.as_raw_fd(), libc::F_SETLK, &lock) },
            0
        );
        assert!(locked(&read(), meta.dev(), meta.ino()));
        fs::remove_file(path).unwrap();
    }
}
