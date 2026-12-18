use crate::capture::{self, Capture, Tap};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State, Window};

struct File {
    name: &'static str,
    bytes: u64,
    sha256: &'static str,
}

const MODEL: &str = "parakeet-tdt-0.6b-v3-int8";
const REPO: &str = "istupakov/parakeet-tdt-0.6b-v3-onnx";
const KNOWN: &str = "676e7dfc730a954fba4463b3c03611ab513fa273";
const KNOWN_DATE: &str = "2026-12-13T10:42:15.000Z";
const REVISION: &str = "revision.json";

const FILES: [File; 4] = [
    File {
        name: "encoder-model.int8.onnx",
        bytes: 652_183_999,
        sha256: "6139d2fa7e1b086097b277c7149725edbab89cc7c7ae64b23c741be4055aff09",
    },
    File {
        name: "decoder_joint-model.int8.onnx",
        bytes: 18_202_004,
        sha256: "eea7483ee3d1a30375daedc8ed83e3960c91b098812127a0d99d1c8977667a70",
    },
    File {
        name: "nemo128.onnx",
        bytes: 139_764,
        sha256: "a9fde1486ebfcc08f328d75ad4610c67835fea58c73ba57e3209a6f6cf019e9f",
    },
    File {
        name: "vocab.txt",
        bytes: 93_939,
        sha256: "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d",
    },
];

const KEY: &str = "dictation-server";
const IDLE_SECS: u64 = 600;
const STEP: Duration = Duration::from_millis(700);
const FRAME: usize = capture::RATE as usize / 50;
const GAP: usize = 10;
const SPOKEN: usize = 50;
const LONGEST: usize = 300;

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Word {
    pub text: String,
    pub heard: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub engine: String,
    pub server_url: String,
    pub server_model: String,
    pub input: String,
    pub words: Vec<Word>,
    pub project_words: BTreeMap<String, Vec<Word>>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            engine: "local".into(),
            server_url: String::new(),
            server_model: "whisper-1".into(),
            input: String::new(),
            words: Vec::new(),
            project_words: BTreeMap::new(),
        }
    }
}

impl Config {
    pub fn check(&mut self) -> Result<(), String> {
        if !["local", "server"].contains(&self.engine.as_str()) {
            return Err(format!("Unknown dictation engine: {}", self.engine));
        }
        self.server_url = self.server_url.trim().trim_end_matches('/').to_string();
        if !self.server_url.is_empty()
            && !self.server_url.starts_with("http://")
            && !self.server_url.starts_with("https://")
        {
            return Err("The server address starts with http:// or https://".into());
        }
        self.server_model = self.server_model.trim().to_string();
        let clean = |words: &mut Vec<Word>| {
            for w in words.iter_mut() {
                w.text = w.text.trim().to_string();
                w.heard = w.heard.trim().to_string();
            }
            words.retain(|w| !w.text.is_empty());
        };
        clean(&mut self.words);
        self.project_words.values_mut().for_each(clean);
        self.project_words.retain(|_, words| !words.is_empty());
        Ok(())
    }
}

#[derive(Default)]
pub struct Dictation {
    capture: Mutex<Option<Capture>>,
    monitor: Mutex<Option<Capture>>,
    model: Arc<Mutex<Option<engine::Model>>>,
    used: AtomicU64,
    download: Mutex<Option<Arc<AtomicBool>>>,
    live: Mutex<Option<Live>>,
}

struct Live {
    stop: Arc<AtomicBool>,
    done: std::thread::JoinHandle<Heard>,
}

#[derive(Default)]
struct Heard {
    done: Vec<String>,
    from: usize,
}

#[derive(Clone, Serialize)]
struct Partial {
    done: String,
    partial: String,
}

fn config(app: &AppHandle) -> Config {
    app.state::<crate::Settings>()
        .config
        .lock()
        .unwrap()
        .dictation
        .clone()
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models")
        .join(MODEL))
}

fn ready(dir: &Path) -> bool {
    FILES.iter().all(|f| dir.join(f.name).is_file())
}

fn beside(dir: &Path, suffix: &str) -> PathBuf {
    dir.with_file_name(format!("{MODEL}.{suffix}"))
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
struct Blob {
    name: String,
    bytes: u64,
    sha256: Option<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
struct Revision {
    sha: String,
    date: String,
    files: Vec<Blob>,
}

impl Revision {
    fn known() -> Self {
        Self {
            sha: KNOWN.into(),
            date: KNOWN_DATE.into(),
            files: FILES
                .iter()
                .map(|f| Blob {
                    name: f.name.into(),
                    bytes: f.bytes,
                    sha256: Some(f.sha256.into()),
                })
                .collect(),
        }
    }

    fn bytes(&self) -> u64 {
        self.files.iter().map(|f| f.bytes).sum()
    }
}

fn installed(dir: &Path) -> Option<Revision> {
    if !ready(dir) {
        return None;
    }
    std::fs::read(dir.join(REVISION))
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .or_else(|| Some(Revision::known()))
}

fn parse(raw: &serde_json::Value) -> Result<Revision, String> {
    let text = |v: &serde_json::Value, key: &str| v[key].as_str().map(String::from);
    let siblings = raw["siblings"]
        .as_array()
        .ok_or("No files in the model repository")?;
    let files = FILES
        .iter()
        .map(|f| {
            let found = siblings
                .iter()
                .find(|s| s["rfilename"] == f.name)
                .ok_or(format!("{} is missing from the model repository", f.name))?;
            Ok(Blob {
                name: f.name.into(),
                bytes: found["size"].as_u64().ok_or("No file size")?,
                sha256: text(&found["lfs"], "sha256"),
            })
        })
        .collect::<Result<_, String>>()?;
    Ok(Revision {
        sha: text(raw, "sha").ok_or("No revision")?,
        date: text(raw, "lastModified").ok_or("No date")?,
        files,
    })
}

async fn latest() -> Result<Revision, String> {
    let raw: serde_json::Value = crate::forge::client()
        .get(format!(
            "https://huggingface.co/api/models/{REPO}/revision/main?blobs=true"
        ))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    parse(&raw)
}

#[derive(Serialize)]
pub struct Status {
    bytes: u64,
    ready: bool,
    available: bool,
    date: Option<String>,
}

#[tauri::command]
pub fn dictation_model(app: AppHandle) -> Status {
    let found = dir(&app).ok().and_then(|d| installed(&d));
    Status {
        bytes: found
            .as_ref()
            .map_or_else(|| Revision::known().bytes(), Revision::bytes),
        ready: found.is_some(),
        available: engine::AVAILABLE,
        date: found.map(|r| r.date),
    }
}

#[derive(Serialize)]
pub struct Newer {
    from: String,
    date: String,
    bytes: u64,
}

#[tauri::command]
pub async fn dictation_check_update(
    app: AppHandle,
    state: State<'_, Dictation>,
) -> Result<Option<Newer>, String> {
    let target = dir(&app)?;
    if state.download.lock().unwrap().is_none() {
        clean(&target);
    }
    let Some(current) = installed(&target) else {
        return Ok(None);
    };
    let found = latest().await?;
    Ok(
        (found.sha != current.sha && found.date > current.date).then(|| Newer {
            from: current.date,
            bytes: found.bytes(),
            date: found.date,
        }),
    )
}

fn clean(target: &Path) {
    let Some(models) = target.parent() else {
        return;
    };
    for entry in std::fs::read_dir(models).into_iter().flatten().flatten() {
        if entry.path() != target && entry.file_name().to_string_lossy().starts_with(MODEL) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

#[tauri::command]
pub fn dictation_folder(app: AppHandle) -> Result<String, String> {
    Ok(dir(&app)?.display().to_string())
}

#[derive(Clone, Serialize)]
struct Progress {
    done: u64,
    total: u64,
}

#[tauri::command]
pub async fn dictation_download(app: AppHandle, state: State<'_, Dictation>) -> Result<(), String> {
    let target = dir(&app)?;
    let current = installed(&target);
    let found = match latest().await {
        Ok(found) => found,
        Err(_) if current.is_none() => Revision::known(),
        Err(e) => return Err(e),
    };
    if current.as_ref().is_some_and(|c| c.sha == found.sha) {
        return Ok(());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    if let Some(old) = state.download.lock().unwrap().replace(cancel.clone()) {
        old.store(true, Ordering::Relaxed);
    }
    let mut result = install(&app, &target, &found, &cancel).await;
    if result.as_ref().is_err_and(|e| e == "model-did-not-load")
        && current.is_none()
        && found.sha != KNOWN
    {
        log::warn!(
            "Dictation: revision {} did not load, installing {KNOWN}",
            found.sha
        );
        result = install(&app, &target, &Revision::known(), &cancel).await;
    }
    let mut slot = state.download.lock().unwrap();
    if slot.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel)) {
        *slot = None;
    }
    result
}

async fn install(
    app: &AppHandle,
    target: &Path,
    revision: &Revision,
    cancel: &AtomicBool,
) -> Result<(), String> {
    let staging = beside(target, "new");
    let marker = staging.join(REVISION);
    let same = std::fs::read(&marker)
        .ok()
        .and_then(|raw| serde_json::from_slice::<Revision>(&raw).ok())
        .is_some_and(|r| &r == revision);
    if !same {
        let _ = std::fs::remove_dir_all(&staging);
    }
    std::fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    std::fs::write(
        &marker,
        serde_json::to_vec(revision).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fetch(app, &staging, revision, cancel).await?;
    let path = staging.clone();
    let works = tauri::async_runtime::spawn_blocking(move || {
        let mut model = engine::load(&path)?;
        transcribe(&mut model, &vec![0.0; capture::RATE as usize])
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Err(e) = works {
        log::warn!("Dictation: revision {} failed its test: {e}", revision.sha);
        let _ = std::fs::remove_dir_all(&staging);
        return Err("model-did-not-load".into());
    }
    *app.state::<Dictation>().model.lock().unwrap() = None;
    swap(target, &staging)
}

fn swap(target: &Path, staging: &Path) -> Result<(), String> {
    let old = beside(target, "old");
    let _ = std::fs::remove_dir_all(&old);
    if target.exists() {
        std::fs::rename(target, &old).map_err(|e| e.to_string())?;
    }
    if let Err(e) = std::fs::rename(staging, target) {
        let _ = std::fs::rename(&old, target);
        return Err(e.to_string());
    }
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

async fn fetch(
    app: &AppHandle,
    target: &Path,
    revision: &Revision,
    cancel: &AtomicBool,
) -> Result<(), String> {
    let total = revision.bytes();
    let mut done = 0u64;
    let mut shown = 0u64;
    let _ = app.emit("dictation-download", Progress { done, total });
    for file in &revision.files {
        let path = target.join(&file.name);
        if path.is_file() {
            done += file.bytes;
            continue;
        }
        let part = target.join(format!("{}.part", file.name));
        let result = async {
            let url = format!(
                "https://huggingface.co/{REPO}/resolve/{}/{}",
                revision.sha, file.name
            );
            let mut response = crate::forge::client()
                .get(url)
                .send()
                .await
                .and_then(|r| r.error_for_status())
                .map_err(|e| e.to_string())?;
            let mut out = std::fs::File::create(&part).map_err(|e| e.to_string())?;
            let mut hash = Sha256::new();
            while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
                if cancel.load(Ordering::Relaxed) {
                    return Err("cancelled".to_string());
                }
                out.write_all(&chunk).map_err(|e| e.to_string())?;
                hash.update(&chunk);
                done += chunk.len() as u64;
                if done - shown > total / 200 {
                    shown = done;
                    let _ = app.emit("dictation-download", Progress { done, total });
                }
            }
            out.flush().map_err(|e| e.to_string())?;
            let sum = format!("{:x}", hash.finalize());
            let written = out.metadata().map_err(|e| e.to_string())?.len();
            if written != file.bytes || file.sha256.as_ref().is_some_and(|s| *s != sum) {
                return Err("The downloaded model is damaged, try again".to_string());
            }
            std::fs::rename(&part, &path).map_err(|e| e.to_string())
        }
        .await;
        if result.is_err() {
            let _ = std::fs::remove_file(&part);
        }
        result?;
    }
    let _ = app.emit("dictation-download", Progress { done: total, total });
    Ok(())
}

#[tauri::command]
pub fn dictation_cancel_download(state: State<Dictation>) {
    if let Some(cancel) = state.download.lock().unwrap().take() {
        cancel.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn dictation_remove(app: AppHandle, state: State<Dictation>) -> Result<(), String> {
    *state.model.lock().unwrap() = None;
    let target = dir(&app)?;
    if state.download.lock().unwrap().is_none() {
        clean(&target);
    }
    match std::fs::remove_dir_all(target) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[tauri::command(async)]
pub fn dictation_inputs() -> Vec<capture::Input> {
    capture::inputs()
}

fn level(app: &AppHandle, window: &str, event: &'static str) -> impl Fn(f32) + Send + 'static {
    let app = app.clone();
    let window = window.to_string();
    move |level| {
        let _ = app.emit_to(window.as_str(), event, level);
    }
}

#[tauri::command(async)]
pub fn dictation_start(
    app: AppHandle,
    window: Window,
    state: State<Dictation>,
) -> Result<(), String> {
    let config = config(&app);
    if config.engine == "local" {
        if !engine::AVAILABLE {
            return Err("Dictation on this computer needs an Apple silicon Mac, use a transcription server instead".into());
        }
        let path = dir(&app)?;
        if !ready(&path) {
            return Err("missing-model".into());
        }
        state.used.fetch_add(1, Ordering::Relaxed);
        unload_later(app.clone());
    }
    let capture = Capture::start(
        &config.input,
        level(&app, window.label(), "dictation-level"),
    )?;
    if config.engine == "local" {
        let stop = Arc::new(AtomicBool::new(false));
        let (tap, slot, path, flag) =
            (capture.tap(), state.model.clone(), dir(&app)?, stop.clone());
        let (app, window) = (app.clone(), window.label().to_string());
        let done = std::thread::spawn(move || {
            listen(
                &tap,
                &flag,
                |text| loaded(&slot, &path, |model| transcribe(model, text)),
                |heard| {
                    let _ = app.emit_to(window.as_str(), "dictation-live", heard);
                },
            )
        });
        if let Some(old) = state.live.lock().unwrap().replace(Live { stop, done }) {
            old.stop.store(true, Ordering::Relaxed);
        }
    }
    if let Some(old) = state.capture.lock().unwrap().replace(capture) {
        old.finish();
    }
    Ok(())
}

fn listen(
    tap: &Tap,
    stop: &AtomicBool,
    mut transcribe: impl FnMut(&[f32]) -> Result<String, String>,
    emit: impl Fn(Partial),
) -> Heard {
    let mut heard = Heard::default();
    let mut floor = f32::MAX;
    loop {
        let began = Instant::now();
        while began.elapsed() < STEP {
            if stop.load(Ordering::Relaxed) {
                return heard;
            }
            std::thread::sleep(Duration::from_millis(40));
        }
        let audio = tap.since(heard.from);
        let levels: Vec<f32> = audio
            .chunks(FRAME)
            .map(|c| (c.iter().map(|s| s * s).sum::<f32>() / c.len() as f32).sqrt())
            .collect();
        let mut sorted = levels.clone();
        sorted.sort_by(f32::total_cmp);
        if let Some(&low) = sorted.get(sorted.len() / 10) {
            floor = floor.min(low);
        }
        let mut rest = &audio[..];
        if let Some(cut) = cut(&levels, (floor * 3.0).max(0.002)) {
            let (head, tail) = audio.split_at((cut * FRAME).min(audio.len()));
            match transcribe(head) {
                Ok(text) if !text.is_empty() => heard.done.push(text),
                Ok(_) => {}
                Err(e) => {
                    log::warn!("Dictation: {e}");
                    return heard;
                }
            }
            heard.from += head.len();
            rest = tail;
        }
        let partial = if rest.len() < capture::RATE as usize / 4 {
            String::new()
        } else {
            transcribe(rest).unwrap_or_default()
        };
        if stop.load(Ordering::Relaxed) {
            return heard;
        }
        emit(Partial {
            done: heard.done.join(" "),
            partial,
        });
    }
}

fn cut(levels: &[f32], quiet: f32) -> Option<usize> {
    let mut run = 0;
    let mut at = None;
    for (i, &level) in levels.iter().enumerate() {
        if level >= quiet {
            run = 0;
            continue;
        }
        run += 1;
        if run >= GAP && i + 1 - run >= SPOKEN {
            at = Some(i + 1 - run / 2);
        }
    }
    if at.is_none() && levels.len() > LONGEST {
        let from = levels.len() - LONGEST / 2;
        let calm = |i: &usize| levels[*i..*i + 5].iter().sum::<f32>();
        at = (from..levels.len() - 5)
            .min_by(|a, b| calm(a).total_cmp(&calm(b)))
            .map(|i| i + 2);
    }
    at
}

#[tauri::command(async)]
pub fn dictation_cancel(state: State<Dictation>) {
    if let Some(live) = state.live.lock().unwrap().take() {
        live.stop.store(true, Ordering::Relaxed);
    }
    if let Some(capture) = state.capture.lock().unwrap().take() {
        capture.finish();
    }
}

#[tauri::command]
pub async fn dictation_stop(
    app: AppHandle,
    state: State<'_, Dictation>,
    prompt: String,
) -> Result<String, String> {
    let capture = state
        .capture
        .lock()
        .unwrap()
        .take()
        .ok_or("Not recording")?;
    let live = state.live.lock().unwrap().take();
    let (samples, heard) = tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(Duration::from_millis(400));
        live.iter()
            .for_each(|l| l.stop.store(true, Ordering::Relaxed));
        let samples = capture.finish();
        (
            samples,
            live.and_then(|l| l.done.join().ok()).unwrap_or_default(),
        )
    })
    .await
    .map_err(|e| e.to_string())?;
    if samples.len() < capture::RATE as usize / 4 {
        return Ok(String::new());
    }
    let config = config(&app);
    if config.engine == "server" {
        return server(&config, &prompt, &samples).await;
    }
    let path = dir(&app)?;
    let slot = state.model.clone();
    state.used.fetch_add(1, Ordering::Relaxed);
    let text = tauri::async_runtime::spawn_blocking(move || {
        let rest = &samples[heard.from.min(samples.len())..];
        let last = if rest.len() < capture::RATE as usize / 4 {
            String::new()
        } else {
            loaded(&slot, &path, |model| transcribe(model, rest))?
        };
        Ok::<_, String>(
            heard
                .done
                .into_iter()
                .chain(Some(last))
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>()
                .join(" "),
        )
    })
    .await
    .map_err(|e| e.to_string())??;
    unload_later(app);
    Ok(text)
}

fn loaded(
    slot: &Mutex<Option<engine::Model>>,
    path: &Path,
    run: impl FnOnce(&mut engine::Model) -> Result<String, String>,
) -> Result<String, String> {
    let mut slot = slot.lock().unwrap();
    if slot.is_none() {
        *slot = Some(engine::load(path)?);
    }
    run(slot.as_mut().unwrap())
}

fn transcribe(model: &mut engine::Model, samples: &[f32]) -> Result<String, String> {
    engine::transcribe(model, &prepared(samples))
}

// The model returns nothing for long stretches when quiet speech leaves exact zeros: pad and dither like NeMo's training input.
fn prepared(samples: &[f32]) -> Vec<f32> {
    let pad = capture::RATE as usize * 3 / 10;
    let mut seed: u32 = 0x9e37_79b9;
    (0..samples.len() + 2 * pad)
        .map(|i| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            let noise = (seed as f32 / u32::MAX as f32 - 0.5) * 0.0035;
            i.checked_sub(pad)
                .and_then(|j| samples.get(j))
                .copied()
                .unwrap_or(0.0)
                + noise
        })
        .collect()
}

fn unload_later(app: AppHandle) {
    let mark = app.state::<Dictation>().used.load(Ordering::Relaxed);
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(IDLE_SECS)).await;
        let state = app.state::<Dictation>();
        if state.used.load(Ordering::Relaxed) == mark {
            *state.model.lock().unwrap() = None;
        }
    });
}

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
mod engine {
    use std::path::Path;
    use transcribe_rs::onnx::Quantization;
    use transcribe_rs::onnx::parakeet::{ParakeetModel, ParakeetParams};

    pub const AVAILABLE: bool = true;
    pub type Model = ParakeetModel;

    pub fn load(path: &Path) -> Result<Model, String> {
        ParakeetModel::load(path, &Quantization::Int8)
            .map_err(|e| format!("The speech model could not be loaded: {e}"))
    }

    pub fn transcribe(model: &mut Model, samples: &[f32]) -> Result<String, String> {
        Ok(model
            .transcribe_with(samples, &ParakeetParams::default())
            .map_err(|e| e.to_string())?
            .text
            .trim()
            .to_string())
    }
}

#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
mod engine {
    use std::path::Path;

    pub const AVAILABLE: bool = false;
    pub type Model = ();

    pub fn load(_: &Path) -> Result<Model, String> {
        Err("Dictation on this computer needs an Apple silicon Mac".into())
    }

    pub fn transcribe(_: &mut Model, _: &[f32]) -> Result<String, String> {
        Err("Dictation on this computer needs an Apple silicon Mac".into())
    }
}

fn endpoint(config: &Config, path: &str) -> Result<String, String> {
    if config.server_url.is_empty() {
        return Err("No transcription server address".into());
    }
    Ok(format!("{}/{path}", config.server_url))
}

fn authorized(request: reqwest::RequestBuilder) -> Result<reqwest::RequestBuilder, String> {
    Ok(match crate::forge::read_secret(KEY)? {
        Some(key) => request.bearer_auth(key),
        None => request,
    })
}

async fn server(config: &Config, prompt: &str, samples: &[f32]) -> Result<String, String> {
    let audio = reqwest::multipart::Part::bytes(capture::wav(samples))
        .file_name("dictation.wav")
        .mime_str("audio/wav")
        .map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new()
        .part("file", audio)
        .text("model", config.server_model.clone())
        .text("prompt", prompt.to_string())
        .text("response_format", "json");
    #[derive(Deserialize)]
    struct Reply {
        text: String,
    }
    let request = crate::forge::client()
        .post(endpoint(config, "audio/transcriptions")?)
        .multipart(form);
    let reply: Reply = authorized(request)?
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(reply.text.trim().to_string())
}

#[tauri::command]
pub async fn dictation_test(app: AppHandle) -> Result<(), String> {
    let config = config(&app);
    let request = crate::forge::client().get(endpoint(&config, "models")?);
    authorized(request)?
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command(async)]
pub fn dictation_has_key() -> Result<bool, String> {
    Ok(crate::forge::read_secret(KEY)?.is_some())
}

#[tauri::command(async)]
pub fn dictation_set_key(key: Option<String>) -> Result<(), String> {
    let key = key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty());
    crate::forge::write_secret(KEY, key.as_deref())
}

#[tauri::command(async)]
pub fn dictation_monitor(
    app: AppHandle,
    window: Window,
    state: State<Dictation>,
    on: bool,
) -> Result<(), String> {
    let mut slot = state.monitor.lock().unwrap();
    if let Some(old) = slot.take() {
        old.finish();
    }
    if on {
        *slot = Some(Capture::start(
            &config(&app).input,
            level(&app, window.label(), "dictation-monitor"),
        )?);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_and_cleans_the_config() {
        let mut config = Config {
            server_url: " https://api.example.com/v1/ ".into(),
            words: vec![
                Word {
                    text: " clippy ".into(),
                    heard: "clipy".into(),
                },
                Word::default(),
            ],
            project_words: [("p".into(), vec![Word::default()])].into(),
            ..Config::default()
        };
        config.check().unwrap();
        assert_eq!(config.server_url, "https://api.example.com/v1");
        assert_eq!(config.words.len(), 1);
        assert_eq!(config.words[0].text, "clippy");
        assert!(config.project_words.is_empty());
        config.engine = "cloud".into();
        assert!(config.check().is_err());
        config.engine = "server".into();
        config.server_url = "ftp://x".into();
        assert!(config.check().is_err());
    }

    #[test]
    fn cuts_at_a_breath_or_after_six_seconds() {
        let speech = |n: usize| vec![0.1f32; n];
        let quiet = |n: usize| vec![0.0f32; n];
        assert_eq!(
            cut(&[speech(60), quiet(12), speech(20)].concat(), 0.01),
            Some(66)
        );
        assert_eq!(
            cut(&[speech(30), quiet(12), speech(20)].concat(), 0.01),
            None
        );
        assert_eq!(
            cut(&[speech(60), quiet(5), speech(20)].concat(), 0.01),
            None
        );
        let mut long = speech(320);
        long[250] = 0.0;
        long[260..265].fill(0.05);
        assert_eq!(cut(&long, 0.01), Some(262));
    }

    #[test]
    fn reads_a_revision_from_hugging_face() {
        let raw = serde_json::json!({
            "sha": "abc",
            "lastModified": "2026-12-17T08:56:20.000Z",
            "siblings": [
                { "rfilename": "README.md", "size": 10 },
                { "rfilename": "encoder-model.int8.onnx", "size": 5, "lfs": { "sha256": "e8", "size": 5 } },
                { "rfilename": "decoder_joint-model.int8.onnx", "size": 4, "lfs": { "sha256": "f4", "size": 4 } },
                { "rfilename": "nemo128.onnx", "size": 3, "lfs": { "sha256": "52", "size": 3 } },
                { "rfilename": "vocab.txt", "size": 2 }
            ]
        });
        let found = parse(&raw).unwrap();
        assert_eq!(found.sha, "abc");
        assert_eq!(found.bytes(), 14);
        assert_eq!(found.files[0].sha256.as_deref(), Some("e8"));
        assert_eq!(found.files[3].sha256, None);
        let mut short = raw.clone();
        short["siblings"].as_array_mut().unwrap().pop();
        assert!(parse(&short).is_err());
    }

    #[test]
    fn swaps_the_new_model_in_and_keeps_the_old_one_on_failure() {
        let root = std::env::temp_dir().join(format!("squadron-swap-{}", std::process::id()));
        let target = root.join(MODEL);
        let staging = beside(&target, "new");
        std::fs::create_dir_all(&target).unwrap();
        std::fs::create_dir_all(&staging).unwrap();
        std::fs::write(target.join("a"), "old").unwrap();
        std::fs::write(staging.join("a"), "new").unwrap();
        swap(&target, &staging).unwrap();
        assert_eq!(std::fs::read_to_string(target.join("a")).unwrap(), "new");
        assert!(!staging.exists() && !beside(&target, "old").exists());
        assert!(swap(&target, &staging).is_err());
        assert_eq!(std::fs::read_to_string(target.join("a")).unwrap(), "new");
        std::fs::create_dir_all(beside(&target, "new")).unwrap();
        std::fs::create_dir_all(root.join("other")).unwrap();
        clean(&target);
        assert!(target.exists() && !staging.exists() && root.join("other").exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn knows_the_installed_revision() {
        let root = std::env::temp_dir().join(format!("squadron-rev-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        assert!(installed(&root).is_none());
        for f in &FILES {
            std::fs::write(root.join(f.name), "").unwrap();
        }
        assert_eq!(installed(&root).unwrap().sha, KNOWN);
        let newer = Revision {
            sha: "abc".into(),
            date: "2026-12-17T08:56:20.000Z".into(),
            files: vec![],
        };
        std::fs::write(root.join(REVISION), serde_json::to_vec(&newer).unwrap()).unwrap();
        assert_eq!(installed(&root).unwrap(), newer);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[ignore]
    fn loads_the_model_in_squadron_model() {
        let path = std::env::var("SQUADRON_MODEL").unwrap();
        let mut model = engine::load(Path::new(&path)).unwrap();
        transcribe(&mut model, &vec![0.0; capture::RATE as usize]).unwrap();
    }

    #[test]
    fn pads_and_dithers_the_samples() {
        let out = prepared(&[0.5; 100]);
        assert_eq!(out.len(), 100 + 2 * 4800);
        assert!(out.iter().all(|s| *s != 0.0));
        assert!(out[..4800].iter().all(|s| s.abs() < 0.002));
        assert!((out[4850] - 0.5).abs() < 0.002);
    }
}
