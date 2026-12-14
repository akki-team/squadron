use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::Manager;

const REPO: &str = "akki-team/squadron";
const LOG_LINES: usize = 200;

#[derive(Serialize)]
pub struct Diagnostics {
    system: String,
    log: Vec<String>,
}

#[tauri::command]
pub fn diagnostics(app: tauri::AppHandle) -> Diagnostics {
    let os = match std::env::consts::OS {
        "macos" => "macOS",
        "windows" => "Windows",
        _ => "Linux",
    };
    let log = app
        .path()
        .app_log_dir()
        .ok()
        .and_then(|dir| {
            std::fs::read_to_string(dir.join(format!("{}.log", app.package_info().name))).ok()
        })
        .unwrap_or_default();
    Diagnostics {
        system: format!("{os} {}", std::env::consts::ARCH),
        log: tail(&log, LOG_LINES),
    }
}

fn tail(text: &str, count: usize) -> Vec<String> {
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(count)..]
        .iter()
        .map(|l| l.to_string())
        .collect()
}

#[tauri::command(async)]
pub fn log_webview_error(text: String) {
    log::error!(target: "webview", "{}", text.chars().take(4000).collect::<String>());
}

#[tauri::command(async)]
pub fn log_slow(text: String) {
    log::warn!(target: "slow", "{}", text.chars().take(1000).collect::<String>());
}

#[derive(Serialize, Deserialize)]
pub struct Issue {
    number: u64,
    title: String,
    state: String,
    html_url: String,
    comments: u64,
}

#[derive(Deserialize)]
struct Found {
    items: Vec<Issue>,
}

#[tauri::command]
pub async fn similar_issues(words: String) -> Result<Vec<Issue>, String> {
    let query = format!("repo:{REPO} is:issue {words}");
    let url = reqwest::Url::parse_with_params(
        "https://api.github.com/search/issues",
        &[("q", query.as_str()), ("per_page", "5")],
    )
    .map_err(|e| e.to_string())?;
    let answer = crate::forge::client()
        .get(url)
        .header("User-Agent", "Squadron")
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    if !answer.status().is_success() {
        return Err(format!("GitHub answered {}.", answer.status()));
    }
    Ok(answer
        .json::<Found>()
        .await
        .map_err(|e| e.to_string())?
        .items)
}

const REMOTE: &str = "github.com/akki-team/squadron";

#[tauri::command]
pub fn can_report(app: tauri::AppHandle) -> bool {
    crate::provider::can_report(&app, REMOTE)
}

#[tauri::command]
pub async fn report_issue(
    app: tauri::AppHandle,
    title: String,
    body: String,
) -> Result<crate::provider::Reported, String> {
    crate::provider::report(&app, REMOTE, title, body).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tail_keeps_the_last_lines() {
        assert_eq!(tail("a\nb\nc\n", 2), vec!["b", "c"]);
        assert_eq!(tail("a", 5), vec!["a"]);
        assert!(tail("", 5).is_empty());
    }
}
