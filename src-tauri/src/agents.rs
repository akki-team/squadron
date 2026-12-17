use crate::claude::{self, Event, Options, Session};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub const NOT_FOUND: &str = "claude-not-found";

struct Agent {
    project: PathBuf,
    options: Options,
    session: Option<Session>,
    session_id: Arc<Mutex<Option<String>>>,
    run: Arc<AtomicU32>,
    fork: bool,
    at: Option<String>,
    worktree: Option<String>,
    dir: Option<PathBuf>,
    stale: bool,
    servers: Vec<String>,
    tools: Vec<String>,
    held: Vec<Value>,
    restrict_once: bool,
    remote_wanted: bool,
    isolated: bool,
}

impl Agent {
    fn isolated_in(&self, dir: &Path) -> bool {
        self.isolated || reviews_branch(dir)
    }
}

pub static REVIEWS: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

fn inside(root: &Path, dir: &Path) -> bool {
    match (root.canonicalize(), dir.canonicalize()) {
        (Ok(root), Ok(real)) => real != root && real.starts_with(root),
        _ => false,
    }
}

pub fn reviews_branch(dir: &Path) -> bool {
    REVIEWS.get().is_some_and(|root| inside(root, dir))
}

pub fn was_review(dir: &Path) -> bool {
    reviews_branch(dir)
        || REVIEWS
            .get()
            .is_some_and(|root| dir.parent() == Some(root.as_path()))
}

pub fn review_checkout(root: &Path, dir: &Path) -> bool {
    let real = dir.canonicalize().ok().or_else(|| {
        let name = dir.file_name()?;
        Some(dir.parent()?.canonicalize().ok()?.join(name))
    });
    match (root.canonicalize(), real) {
        (Ok(root), Some(real)) => real.parent() == Some(root.as_path()),
        _ => false,
    }
}

#[derive(Default)]
pub struct Agents {
    list: Mutex<HashMap<String, Agent>>,
    endpoint: Mutex<Option<(u16, PathBuf)>>,
    pilot: AtomicBool,
    browser: AtomicBool,
}

#[derive(Clone, Serialize)]
struct Line<'a> {
    id: &'a str,
    line: &'a str,
}

#[derive(Clone, Serialize)]
struct Exit<'a> {
    id: &'a str,
    stderr: &'a str,
}

fn write_private(path: &std::path::Path, text: &str) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(path.parent().unwrap())?;
    let mut open = std::fs::OpenOptions::new();
    open.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    std::io::Write::write_all(&mut open.open(path)?, text.as_bytes())?;
    Ok(path.to_path_buf())
}

impl Agents {
    pub fn endpoint(&self, port: u16, dir: PathBuf) {
        *self.endpoint.lock().unwrap() = Some((port, dir));
    }

    pub fn set_pilot(&self, on: bool) {
        self.pilot.store(on, Ordering::Relaxed);
        crate::keys::KEYS.set_pilot(on);
    }

    pub fn set_browser(&self, on: bool) {
        self.browser
            .store(on && cfg!(target_os = "linux"), Ordering::Relaxed);
    }

    pub fn pids(&self) -> HashMap<u32, String> {
        self.list
            .lock()
            .unwrap()
            .iter()
            .filter_map(|(id, a)| {
                Some((a.session.as_ref().filter(|s| s.alive())?.pid(), id.clone()))
            })
            .collect()
    }

    pub fn refresh_all(&self) {
        for agent in self.list.lock().unwrap().values_mut() {
            agent.stale |= agent.session.as_ref().is_some_and(Session::alive);
        }
    }

    pub fn refresh_account(&self, account: &str) {
        for agent in self.list.lock().unwrap().values_mut() {
            agent.stale |= agent.options.account.as_deref() == Some(account)
                && agent.session.as_ref().is_some_and(Session::alive);
        }
    }

    fn mcp(&self, id: &str) -> Option<String> {
        let endpoint = self.endpoint.lock().unwrap();
        let (port, dir) = endpoint.as_ref()?;
        let config = crate::permissions::mcp_config(
            *port,
            id,
            self.pilot.load(Ordering::Relaxed),
            self.browser.load(Ordering::Relaxed),
        );
        match write_private(&dir.join(format!("{id}.json")), &config) {
            Ok(path) => Some(path.to_string_lossy().into_owned()),
            Err(e) => {
                log::warn!("MCP config file not written, passing it inline: {e}");
                Some(config)
            }
        }
    }

    pub fn register(
        &self,
        id: &str,
        project: PathBuf,
        options: Options,
        session_id: Option<String>,
        fork: bool,
        isolated: bool,
    ) -> Result<(), String> {
        options.check()?;
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err("Invalid agent id.".into());
        }
        if session_id.as_deref().is_some_and(|s| {
            s.is_empty() || s.len() > 64 || !s.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        }) {
            return Err("Invalid session id.".into());
        }
        self.list
            .lock()
            .unwrap()
            .entry(id.to_string())
            .or_insert_with(|| Agent {
                project,
                options,
                session: None,
                session_id: Arc::new(Mutex::new(session_id)),
                run: Default::default(),
                fork,
                at: None,
                worktree: None,
                dir: None,
                stale: false,
                servers: Vec::new(),
                tools: Vec::new(),
                held: Vec::new(),
                restrict_once: false,
                remote_wanted: false,
                isolated,
            })
            .isolated |= isolated;
        Ok(())
    }

    pub fn isolated(&self, id: &str) -> bool {
        self.list
            .lock()
            .unwrap()
            .get(id)
            .is_some_and(|a| a.isolated)
    }

    pub fn set_dir(&self, id: &str, dir: Option<PathBuf>) -> Result<Option<PathBuf>, String> {
        let (project, isolated, home) = {
            let list = self.list.lock().unwrap();
            let agent = list.get(id).ok_or("Unknown agent.")?;
            (agent.project.clone(), agent.isolated, agent.dir.is_none())
        };
        if isolated && !dir.as_deref().map_or(home, reviews_branch) {
            return Err("A review agent stays in its review checkout.".into());
        }
        let real = match &dir {
            Some(d) => crate::git::worktree_of(&project, d)?,
            None => None,
        };
        let mut list = self.list.lock().unwrap();
        list.get_mut(id).ok_or("Unknown agent.")?.dir = real.as_ref().and(dir);
        Ok(real)
    }

    pub fn rehome(&self, from: &Path, to: &Path) {
        for agent in self.list.lock().unwrap().values_mut() {
            if agent.project != from {
                continue;
            }
            agent.project = to.to_path_buf();
            if let Some(dir) = agent
                .dir
                .as_ref()
                .and_then(|d| d.strip_prefix(from).ok())
                .map(|rest| to.join(rest))
            {
                agent.dir = Some(dir);
            }
        }
    }

    /// Keeps the on-demand MCP servers an agent uses and gives them to its process now and at each start.
    pub fn set_servers(
        &self,
        id: &str,
        names: Vec<String>,
        on_demand: &crate::ondemand::OnDemand,
    ) -> Result<(), String> {
        let configs = on_demand.configs(&names);
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        let dir = agent
            .dir
            .clone()
            .filter(|d| d.is_dir())
            .unwrap_or_else(|| agent.project.clone());
        let added: Vec<String> = names
            .iter()
            .filter(|n| !agent.servers.contains(n))
            .cloned()
            .collect();
        let alive = agent.session.as_ref().is_some_and(Session::alive);
        let toggles = if alive && !agent.isolated_in(&dir) {
            on_demand.connector_toggles(&dir, &names, &added)?
        } else {
            Vec::new()
        };
        agent.servers = names;
        if let Some(session) = agent.session.as_mut().filter(|s| s.alive()) {
            session
                .request(
                    "mcp:set",
                    serde_json::json!({"subtype": "mcp_set_servers", "servers": configs}),
                )
                .map_err(|e| e.to_string())?;
            for (name, on) in toggles {
                session
                    .control(
                        serde_json::json!({"subtype": "mcp_toggle", "serverName": name, "enabled": on}),
                    )
                    .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    /// Keeps the built-in tools an agent turned on; a running session takes them at its next message, through a restart with `--resume`.
    pub fn set_tools(&self, id: &str, mut tools: Vec<String>) -> Result<(), String> {
        if let Some(bad) = tools
            .iter()
            .find(|t| !claude::OPTIONAL_TOOLS.contains(&t.as_str()))
        {
            return Err(format!("Unknown tool: {bad}"));
        }
        tools.sort();
        tools.dedup();
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if agent.tools != tools {
            agent.stale |= agent.session.as_ref().is_some_and(Session::alive);
            agent.tools = tools;
        }
        Ok(())
    }

    pub fn new_worktree(&self, id: &str, name: &str) -> Result<(), String> {
        let valid = !name.is_empty()
            && name.len() <= 64
            && name.starts_with(|c: char| c.is_ascii_alphanumeric())
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
        if !valid {
            return Err("Invalid worktree name: use letters, digits, - _ and . only.".into());
        }
        let mut list = self.list.lock().unwrap();
        list.get_mut(id).ok_or("Unknown agent.")?.worktree = Some(name.into());
        Ok(())
    }

    fn restore_launch(
        &self,
        id: &str,
        (worktree, fork, at): (Option<String>, bool, Option<String>),
    ) {
        if let Some(agent) = self.list.lock().unwrap().get_mut(id) {
            agent.worktree = agent.worktree.take().or(worktree);
            agent.fork |= fork;
            agent.at = agent.at.take().or(at);
        }
    }

    pub fn fork_at(&self, id: &str, at: &str) -> Result<(), String> {
        if at.len() != 36 || !at.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
            return Err("Invalid message id.".into());
        }
        let mut list = self.list.lock().unwrap();
        list.get_mut(id).ok_or("Unknown agent.")?.at = Some(at.into());
        Ok(())
    }

    pub fn rewind(&self, id: &str, at: Option<&str>) -> Result<(), String> {
        if let Some(at) = at {
            self.fork_at(id, at)?;
        }
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if let Some(session) = agent.session.take() {
            let _ = session.stop();
        }
        agent.fork = at.is_some();
        if at.is_none() {
            agent.at = None;
            *agent.session_id.lock().unwrap() = None;
        }
        Ok(())
    }

    pub fn session_id(&self, id: &str) -> Option<String> {
        let list = self.list.lock().unwrap();
        list.get(id)?.session_id.lock().unwrap().clone()
    }

    pub fn send(
        &self,
        app: &AppHandle,
        program: &str,
        id: &str,
        content: Value,
    ) -> Result<String, String> {
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        send(self, app, program, id, agent, content)
    }

    pub fn set_options(&self, id: &str, options: Options) -> Result<(), String> {
        options.check()?;
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if let Some(session) = agent.session.as_mut().filter(|s| s.alive()) {
            if options.mode != agent.options.mode {
                session
                    .control(
                        serde_json::json!({"subtype": "set_permission_mode", "mode": options.mode}),
                    )
                    .map_err(|e| e.to_string())?;
            }
            if options.model != agent.options.model {
                session
                    .control(serde_json::json!({"subtype": "set_model", "model": options.model}))
                    .map_err(|e| e.to_string())?;
            }
            agent.stale |= options.effort != agent.options.effort
                || options.advisor != agent.options.advisor
                || options.account != agent.options.account;
        }
        agent.options = options;
        Ok(())
    }

    pub fn remote(
        &self,
        app: &AppHandle,
        program: &str,
        id: &str,
        enabled: bool,
    ) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if !agent.session.as_ref().is_some_and(Session::alive) {
            if !enabled {
                return Ok(());
            }
            if !agent.held.is_empty() {
                agent.remote_wanted = true;
                return Ok(());
            }
            spawn(self, app, program, id, agent)?;
        }
        agent
            .session
            .as_mut()
            .unwrap()
            .control(serde_json::json!({"subtype": "remote_control", "enabled": enabled}))
            .map_err(|e| e.to_string())
    }

    pub fn interrupt(&self, id: &str) -> Result<(), String> {
        let list = self.list.lock().unwrap();
        match list.get(id).and_then(|a| a.session.as_ref()) {
            Some(session) => session.interrupt().map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }

    pub fn context_usage(
        &self,
        app: &AppHandle,
        program: &str,
        id: &str,
        start: bool,
    ) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if !agent.session.as_ref().is_some_and(Session::alive) {
            if !start || !agent.held.is_empty() || asking(app, agent).is_some() {
                return Ok(());
            }
            spawn(self, app, program, id, agent)?;
        }
        agent
            .session
            .as_mut()
            .unwrap()
            .control(serde_json::json!({"subtype": "get_context_usage"}))
            .map_err(|e| e.to_string())
    }

    pub fn stop_task(&self, id: &str, task_id: &str) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        match list
            .get_mut(id)
            .and_then(|a| a.session.as_mut())
            .filter(|s| s.alive())
        {
            Some(session) => session
                .control(serde_json::json!({"subtype": "stop_task", "task_id": task_id}))
                .map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }

    pub fn request(
        &self,
        id: &str,
        request_id: &str,
        request: serde_json::Value,
    ) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        list.get_mut(id)
            .and_then(|a| a.session.as_mut())
            .filter(|s| s.alive())
            .ok_or("The agent is not running.")?
            .request(request_id, request)
            .map_err(|e| e.to_string())
    }

    pub fn stop_turn(&self, id: &str) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        match list.get_mut(id).and_then(|a| a.session.as_mut()) {
            Some(session) => session
                .control(serde_json::json!({"subtype": "interrupt"}))
                .map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }

    pub fn reload(&self, app: &AppHandle, program: &str, id: &str) -> Result<(), String> {
        let mut list = self.list.lock().unwrap();
        let agent = list.get_mut(id).ok_or("Unknown agent.")?;
        if let Some(session) = agent.session.take() {
            let _ = session.stop();
        }
        if asking(app, agent).is_some() {
            return Ok(());
        }
        spawn(self, app, program, id, agent)
    }

    pub fn place(&self, id: &str) -> Option<(PathBuf, PathBuf)> {
        let list = self.list.lock().unwrap();
        let agent = list.get(id)?;
        Some((agent.project.clone(), workdir(agent).to_path_buf()))
    }

    pub fn restrict_once(&self, id: &str) {
        if let Some(agent) = self.list.lock().unwrap().get_mut(id) {
            agent.restrict_once = true;
        }
    }

    pub fn release(&self, app: &AppHandle, program: &str, project: &Path) {
        let mut list = self.list.lock().unwrap();
        for (id, agent) in list.iter_mut() {
            if agent.held.is_empty()
                || !crate::projects::same_folder(&agent.project, project)
                || asking(app, agent).is_some()
            {
                continue;
            }
            let held = std::mem::take(&mut agent.held);
            let remote = std::mem::take(&mut agent.remote_wanted);
            let error = held
                .into_iter()
                .try_for_each(|content| send(self, app, program, id, agent, content).map(drop))
                .err();
            if let (true, None, Some(session)) = (remote, &error, agent.session.as_mut()) {
                let _ = session
                    .control(serde_json::json!({"subtype": "remote_control", "enabled": true}));
            }
            let _ = app.emit("trust-settled", Settled { agent: id, error });
        }
    }

    pub fn archive(&self, id: &str) {
        if let Some(agent) = self.list.lock().unwrap().remove(id) {
            stop(agent);
        }
    }

    pub fn stop_all(&self) {
        self.list
            .lock()
            .unwrap()
            .drain()
            .for_each(|(_, agent)| stop(agent));
    }

    /// Stops every Claude Code process before the app quits, and returns per agent the messages it had not read yet.
    pub fn close_all(&self) -> HashMap<String, Vec<Value>> {
        let closing: Vec<(String, Session)> = self
            .list
            .lock()
            .unwrap()
            .iter_mut()
            .filter_map(|(id, agent)| {
                agent.run.fetch_add(1, Ordering::SeqCst);
                let session = agent.session.take()?;
                let _ = session.stop();
                Some((id.clone(), session))
            })
            .collect();
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline && closing.iter().any(|(_, s)| s.alive()) {
            std::thread::sleep(Duration::from_millis(50));
        }
        closing
            .into_iter()
            .filter_map(|(id, session)| {
                let unread = session.unread();
                (!unread.is_empty()).then_some((id, unread))
            })
            .collect()
    }

    /// Stops the process of an agent that has nothing left to do; its next message starts it again with `--resume`.
    pub fn sleep(&self, id: &str) -> bool {
        let mut list = self.list.lock().unwrap();
        let Some(agent) = list.get_mut(id) else {
            return false;
        };
        if !agent
            .session
            .as_ref()
            .is_some_and(|s| s.alive() && !s.busy())
        {
            return false;
        }
        let _ = agent.session.take().unwrap().stop();
        true
    }
}

fn stop(agent: Agent) {
    agent.run.store(u32::MAX, Ordering::SeqCst);
    if let Some(session) = agent.session {
        let _ = session.stop();
    }
}

#[derive(Clone, Serialize)]
struct Settled<'a> {
    agent: &'a str,
    error: Option<String>,
}

#[derive(Clone, Serialize)]
struct TrustAsk<'a> {
    agent: &'a str,
    check: crate::trust::Check,
}

fn workdir(agent: &Agent) -> &Path {
    agent
        .dir
        .as_deref()
        .filter(|d| d.is_dir())
        .unwrap_or(&agent.project)
}

fn trust_of(app: &AppHandle, agent: &Agent) -> crate::trust::Check {
    let restricted = crate::trust::Trust::default();
    let trust = app.try_state::<crate::Projects>().and_then(|projects| {
        projects
            .list
            .lock()
            .unwrap()
            .iter()
            .find(|p| crate::projects::same_folder(&p.path, &agent.project))
            .map(|p| p.trust.clone())
    });
    let trust = match &trust {
        Some(trust) => trust.as_ref(),
        None => Some(&restricted),
    };
    crate::trust::check(trust, workdir(agent))
}

fn asking(app: &AppHandle, agent: &Agent) -> Option<crate::trust::Check> {
    if agent.restrict_once || agent.isolated_in(workdir(agent)) {
        return None;
    }
    Some(trust_of(app, agent)).filter(|c| c.state == crate::trust::State::Ask)
}

fn send(
    agents: &Agents,
    app: &AppHandle,
    program: &str,
    id: &str,
    agent: &mut Agent,
    content: Value,
) -> Result<String, String> {
    if agent.stale && !agent.session.as_ref().is_some_and(Session::busy) {
        if let Some(session) = agent.session.take() {
            let _ = session.stop();
        }
        agent.stale = false;
    }
    if !agent.session.as_ref().is_some_and(Session::alive) {
        if !agent.held.is_empty() {
            agent.held.push(content);
            return Ok(String::new());
        }
        if let Some(check) = asking(app, agent) {
            agent.held.push(content);
            let _ = app.emit("trust-ask", TrustAsk { agent: id, check });
            return Ok(String::new());
        }
        spawn(agents, app, program, id, agent)?;
    }
    let sent = agent.session.as_mut().unwrap().send_content(content);
    if sent.is_err() {
        agent.session = None;
    }
    sent.map_err(|e| format!("Message not delivered to Claude Code: {e}"))
}

fn spawn(
    agents: &Agents,
    app: &AppHandle,
    program: &str,
    id: &str,
    agent: &mut Agent,
) -> Result<(), String> {
    if !agent.project.is_dir() {
        return Err("The project folder cannot be found.".into());
    }
    let once = std::mem::take(&mut agent.restrict_once);
    let restricted = once || trust_of(app, agent).state != crate::trust::State::Trusted;
    let run = agent.run.fetch_add(1, Ordering::SeqCst) + 1;
    let resume = agent.session_id.lock().unwrap().clone();
    let dir = workdir(agent);
    let mut cmd = claude::command(
        program,
        dir,
        &agent.options,
        resume.as_deref(),
        agent.fork,
        agent.at.as_deref(),
        agents.mcp(id).as_deref(),
    );
    crate::accounts::apply(&mut cmd, agent.options.account.as_deref())?;
    let workdir = dir.to_path_buf();
    let isolated = agent.isolated_in(dir);
    if isolated || restricted {
        cmd.args(["--setting-sources", "user", "--strict-mcp-config"]);
    }
    let off: Vec<&str> = claude::OPTIONAL_TOOLS
        .into_iter()
        .filter(|t| !agent.tools.iter().any(|on| on == t))
        .collect();
    if !off.contains(&"Artifact") {
        cmd.env("CLAUDE_CODE_ARTIFACT", "1");
    }
    if !off.is_empty() {
        cmd.arg("--disallowedTools").arg(off.join(","));
    }
    crate::askpass::env(&mut cmd, id);
    if let Some(dir) = crate::artifacts::ROOT
        .get()
        .and_then(|root| crate::artifacts::agent_dir(root, id).ok())
    {
        let _ = std::fs::create_dir_all(&dir);
        cmd.env("SQUADRON_ARTIFACTS", dir);
    }
    let launch = (
        agent.worktree.take(),
        std::mem::take(&mut agent.fork),
        agent.at.take(),
    );
    if let Some(name) = &launch.0 {
        cmd.args(["--worktree", name]);
    }
    let started = Arc::new(AtomicBool::new(false));
    let (seen, unseen, pending) = (started.clone(), started, launch.clone());
    let (lines_app, exit_app) = (app.clone(), app.clone());
    let (lines_id, exit_id) = (id.to_string(), id.to_string());
    let (lines_run, exit_run) = (agent.run.clone(), agent.run.clone());
    let session_id = agent.session_id.clone();
    let project = agent.project.clone();
    let gate = app.state::<crate::permissions::Gate>().inner().clone();
    let session = Session::start_gated(
        cmd,
        Some((gate, id.to_string())),
        move |line, event| {
            if lines_run.load(Ordering::SeqCst) != run {
                return;
            }
            if let Event::System {
                session_id: Some(s),
                ..
            } = &event
            {
                *session_id.lock().unwrap() = Some(s.clone());
                seen.store(true, Ordering::SeqCst);
            }
            let corrected = line
                .contains("\"messageBreakdown\"")
                .then(|| session_id.lock().unwrap().clone())
                .flatten()
                .and_then(|id| crate::sessions::transcript_file(&project, &id).ok())
                .and_then(|file| std::fs::File::open(file).ok())
                .and_then(|file| {
                    let excess = crate::sessions::image_excess(std::io::BufReader::new(file));
                    crate::sessions::correct_usage(line, &excess)
                });
            let _ = lines_app.emit(
                "agent-line",
                Line {
                    id: &lines_id,
                    line: corrected.as_deref().unwrap_or(line),
                },
            );
        },
        move |stderr| {
            if exit_run.load(Ordering::SeqCst) == run {
                if !unseen.load(Ordering::SeqCst) {
                    exit_app.state::<Agents>().restore_launch(&exit_id, pending);
                }
                let _ = exit_app.emit(
                    "agent-exit",
                    Exit {
                        id: &exit_id,
                        stderr: &stderr,
                    },
                );
            }
        },
    )
    .map_err(|e| {
        (agent.worktree, agent.fork, agent.at) = launch;
        match e.kind() {
            ErrorKind::NotFound => NOT_FOUND.to_string(),
            _ => format!("Claude Code could not start: {e}"),
        }
    })?;
    let mut session = session;
    let _ = session.control(serde_json::json!({"subtype": "initialize"}));
    if !isolated && !restricted {
        let toggles = app
            .state::<crate::ondemand::OnDemand>()
            .connector_toggles(&workdir, &agent.servers, &[])
            .unwrap_or_default();
        for (name, on) in toggles {
            let _ = session.control(
                serde_json::json!({"subtype": "mcp_toggle", "serverName": name, "enabled": on}),
            );
        }
    }
    if !agent.servers.is_empty() {
        let configs = app
            .state::<crate::ondemand::OnDemand>()
            .configs(&agent.servers);
        let _ = session.request(
            "mcp:set",
            serde_json::json!({"subtype": "mcp_set_servers", "servers": configs}),
        );
    }
    agent.session = Some(session);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_mcp_token_in_a_private_file() {
        let dir = std::env::temp_dir().join(format!("squadron-mcp-{}", uuid::Uuid::new_v4()));
        let agents = Agents::default();
        agents.endpoint(4242, dir.clone());
        let path = PathBuf::from(agents.mcp("a1").unwrap());
        assert_eq!(path, dir.join("a1.json"));
        let token = crate::keys::KEYS.issue("a1", crate::keys::Route::Gate);
        assert!(std::fs::read_to_string(&path).unwrap().contains(&token));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keeps_only_the_optional_tools_an_agent_turned_on() {
        let agents = Agents::default();
        let options = Options {
            model: "haiku".into(),
            effort: "low".into(),
            mode: "default".into(),
            agent: None,
            advisor: None,
            account: None,
        };
        agents
            .register("a1", PathBuf::from("/tmp"), options, None, false, false)
            .unwrap();
        assert!(agents.set_tools("a1", vec!["Bash".into()]).is_err());
        assert!(agents.set_tools("nobody", vec![]).is_err());
        agents
            .set_tools(
                "a1",
                vec!["Workflow".into(), "Artifact".into(), "Workflow".into()],
            )
            .unwrap();
        let list = agents.list.lock().unwrap();
        assert_eq!(list["a1"].tools, ["Artifact", "Workflow"]);
        assert!(!list["a1"].stale);
    }

    #[test]
    fn rewinds_to_a_message_or_to_a_fresh_session() {
        let agents = Agents::default();
        let options = Options {
            model: "haiku".into(),
            effort: "low".into(),
            mode: "default".into(),
            agent: None,
            advisor: None,
            account: None,
        };
        let session = "2654721f-e7e6-4b3c-a2a7-25979e1d1873";
        agents
            .register(
                "a1",
                PathBuf::from("/tmp"),
                options,
                Some(session.into()),
                false,
                false,
            )
            .unwrap();
        assert!(
            agents
                .rewind("a1", Some("--dangerously-skip-permissions-0000"))
                .is_err()
        );
        assert!(!agents.list.lock().unwrap()["a1"].fork);
        agents.rewind("a1", Some(session)).unwrap();
        {
            let list = agents.list.lock().unwrap();
            assert!(list["a1"].fork);
            assert_eq!(list["a1"].at.as_deref(), Some(session));
        }
        agents.rewind("a1", None).unwrap();
        assert!(!agents.list.lock().unwrap()["a1"].fork);
        assert_eq!(agents.session_id("a1"), None);
    }

    #[test]
    fn accepts_only_a_message_uuid_as_fork_point() {
        let agents = Agents::default();
        let options = Options {
            model: "haiku".into(),
            effort: "low".into(),
            mode: "default".into(),
            agent: None,
            advisor: None,
            account: None,
        };
        agents
            .register(
                "a1",
                PathBuf::from("/tmp"),
                options.clone(),
                Some("2654721f-e7e6-4b3c-a2a7-25979e1d1873".into()),
                true,
                false,
            )
            .unwrap();
        assert!(
            agents
                .register(
                    "a2",
                    PathBuf::from("/tmp"),
                    options,
                    Some("--resume".into()),
                    false,
                    false
                )
                .is_err()
        );
        assert!(
            agents
                .fork_at("a1", "2654721f-e7e6-4b3c-a2a7-25979e1d1873")
                .is_ok()
        );
        assert!(
            agents
                .fork_at("a1", "--dangerously-skip-permissions-0000")
                .is_err()
        );
        assert!(
            agents
                .fork_at("missing", "2654721f-e7e6-4b3c-a2a7-25979e1d1873")
                .is_err()
        );
        assert!(agents.new_worktree("a1", "bat-809-t70").is_ok());
        assert!(
            agents
                .set_dir("a1", Some(PathBuf::from("relative/wt")))
                .is_err()
        );
        assert_eq!(agents.set_dir("a1", Some(PathBuf::from("/tmp/"))), Ok(None));
        assert!(agents.set_dir("a1", Some(PathBuf::from("/"))).is_err());
        assert!(agents.set_dir("a1", None).is_ok());
        assert!(agents.new_worktree("a1", "--tmux").is_err());
        assert!(agents.new_worktree("a1", "a b").is_err());
    }

    fn options() -> Options {
        Options {
            model: "haiku".into(),
            effort: "low".into(),
            mode: "default".into(),
            agent: None,
            advisor: None,
            account: None,
        }
    }

    fn git(dir: &Path, args: &[&str]) {
        let ok = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .output()
            .unwrap()
            .status
            .success();
        assert!(ok, "git {args:?}");
    }

    #[test]
    fn recognises_a_review_checkout_by_its_real_path() {
        let tmp = std::env::temp_dir().join(format!("squadron-inside-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let root = tmp.join("data/reviews");
        std::fs::create_dir_all(root.join("p-1")).unwrap();
        std::fs::create_dir_all(tmp.join("outside")).unwrap();
        std::os::unix::fs::symlink(tmp.join("data"), tmp.join("linked")).unwrap();
        std::os::unix::fs::symlink(tmp.join("outside"), root.join("p-2")).unwrap();
        let linked = tmp.join("linked/reviews");
        assert!(inside(&root, &root.join("p-1")));
        assert!(inside(&linked, &root.join("p-1")));
        assert!(inside(&root, &linked.join("p-1")));
        assert!(inside(&root, &root.join("p-1/../p-1")));
        assert!(!inside(&root, &root));
        assert!(!inside(&root, &root.join("p-1/../..")));
        assert!(!inside(&root, &root.join("p-2")));
        assert!(!inside(&root, &root.join("missing")));
        assert!(review_checkout(&root, &root.join("p-1")));
        assert!(review_checkout(&linked, &root.join("missing")));
        assert!(!review_checkout(&root, &root.join("p-2")));
        assert!(!review_checkout(&root, &root.join("p-1/sub")));
        assert!(!review_checkout(&root, &root.join("p-1/..")));
        assert!(!review_checkout(&root, &tmp.join("outside")));
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_review_agent_keeps_its_isolation_and_its_checkout() {
        let root = REVIEWS.get_or_init(|| {
            std::env::temp_dir().join(format!("squadron-reviews-{}", std::process::id()))
        });
        let tmp =
            std::env::temp_dir().join(format!("squadron-review-agent-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let project = tmp.join("project");
        let review = root.join("project-7");
        let other = tmp.join("other");
        std::fs::create_dir_all(&project).unwrap();
        std::fs::create_dir_all(root).unwrap();
        git(&project, &["init", "-q"]);
        git(&project, &["commit", "-q", "--allow-empty", "-m", "init"]);
        git(
            &project,
            &[
                "worktree",
                "add",
                "-q",
                "--detach",
                review.to_str().unwrap(),
            ],
        );
        git(
            &project,
            &["worktree", "add", "-q", "--detach", other.to_str().unwrap()],
        );

        let agents = Agents::default();
        agents
            .register("r1", project.clone(), options(), None, false, true)
            .unwrap();
        assert!(agents.set_dir("r1", None).is_ok());
        assert!(
            agents
                .set_dir("r1", Some(review.clone()))
                .unwrap()
                .is_some()
        );
        assert!(agents.set_dir("r1", Some(other.clone())).is_err());
        assert!(agents.set_dir("r1", Some(project.clone())).is_err());
        assert!(agents.set_dir("r1", None).is_err());
        agents
            .register("r1", project.clone(), options(), None, false, false)
            .unwrap();
        assert!(agents.isolated("r1"));
        {
            let list = agents.list.lock().unwrap();
            assert_eq!(list["r1"].dir.as_deref(), Some(review.as_path()));
            assert!(list["r1"].isolated_in(&project));
            assert!(list["r1"].isolated_in(&other));
        }

        agents
            .register("w1", project.clone(), options(), None, false, false)
            .unwrap();
        assert!(agents.set_dir("w1", Some(other.clone())).unwrap().is_some());
        assert!(
            agents
                .set_dir("w1", Some(review.clone()))
                .unwrap()
                .is_some()
        );
        assert!(agents.set_dir("w1", None).is_ok());
        {
            let list = agents.list.lock().unwrap();
            assert!(!list["w1"].isolated_in(&project));
            assert!(!list["w1"].isolated_in(&other));
            assert!(list["w1"].isolated_in(&review));
        }

        assert!(reviews_branch(&review));
        assert!(!reviews_branch(&other));
        let detached = crate::projects::branch(&review).unwrap();
        assert!(detached.len() == 7 && detached.chars().all(|c| c.is_ascii_hexdigit()));
        assert!(was_review(&review));
        assert!(was_review(&root.join("project-8")));
        assert!(!was_review(&other));
        assert!(!was_review(&root.join("project-7/sub/../../../x")));
        let _ = std::fs::remove_dir_all(&tmp);
        let _ = std::fs::remove_dir_all(root);
    }
}
