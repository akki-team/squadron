use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct Item {
    pub text: String,
    #[serde(default)]
    pub status: String,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct Decision {
    pub text: String,
    #[serde(default)]
    pub by: String,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct FileRole {
    pub path: String,
    #[serde(default)]
    pub role: String,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct Dossier {
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub state: Vec<Item>,
    #[serde(default)]
    pub decisions: Vec<Decision>,
    #[serde(default)]
    pub files: Vec<FileRole>,
    #[serde(default)]
    pub next: Vec<String>,
    #[serde(default)]
    pub written: u64,
    #[serde(default)]
    pub read: HashMap<String, u64>,
}

pub const PROMPT: &str = "You keep the dossier of a Kanban task: the next agent that continues the task reads it instead of the whole session. You receive the task, the current dossier as JSON (empty the first time) and the new part of the agent session: user messages, assistant replies, tool calls, command outputs and errors. Trust tool outputs and errors over what the assistant claims. Update the dossier: keep what is still true, change what the new part changed, drop what is obsolete. Write in the language of the user's messages. Reply with JSON only, no code fences: {\"summary\": \"where the task stands, one or two sentences\", \"state\": [{\"text\": \"a checked fact, short\", \"status\": \"done\" | \"failing\" | \"open\"}], \"decisions\": [{\"text\": \"a choice and why, one line\", \"by\": \"user\" | \"agent\"}], \"files\": [{\"path\": \"path from the repository root\", \"role\": \"what it holds for this task, a few words\"}], \"next\": [\"what is left, in order\"]}. At most 8 state items, 8 decisions, 10 files and 5 next steps. Keep branch names, commit hashes, pull request numbers and test results that a fresh agent needs.";

const DROP: [&str; 12] = [
    "Read",
    "Grep",
    "Glob",
    "Edit",
    "Write",
    "MultiEdit",
    "NotebookEdit",
    "TodoWrite",
    "TaskCreate",
    "TaskUpdate",
    "ToolSearch",
    "Skill",
];

const MAX_INPUT: usize = 150_000;

pub const BRIEFING: &str = "You continue the Kanban task ";

fn keep_for(tool: &str) -> usize {
    match tool {
        "Bash" => 1500,
        "Agent" | "Task" => 2000,
        "WebFetch" => 1200,
        "WebSearch" => 800,
        _ => 600,
    }
}

fn clip(text: &str, max: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= max {
        return text.to_string();
    }
    let head = max * 2 / 3;
    let tail = max - head;
    format!(
        "{}\n[… {} chars cut …]\n{}",
        chars[..head].iter().collect::<String>(),
        chars.len() - max,
        chars[chars.len() - tail..].iter().collect::<String>()
    )
}

fn text_of(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(blocks) => blocks
            .iter()
            .filter(|b| b["type"] == "text")
            .filter_map(|b| b["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

fn own(text: &str) -> &str {
    if !text.starts_with(BRIEFING) {
        return text;
    }
    text.split_once("# The user now says\n\n")
        .map(|(_, said)| said)
        .unwrap_or("")
}

pub fn condense(jsonl: &str) -> String {
    let mut tools: HashMap<String, String> = HashMap::new();
    let mut lines = Vec::new();
    for line in jsonl.lines() {
        let Ok(event) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if event["isSidechain"].as_bool() == Some(true) {
            continue;
        }
        let content = &event["message"]["content"];
        match event["type"].as_str() {
            Some("user") => match content {
                Value::String(s) if !s.starts_with('<') => lines.push(format!("USER: {}", own(s))),
                Value::Array(blocks) => {
                    for b in blocks {
                        match b["type"].as_str() {
                            Some("text") => {
                                let t = b["text"].as_str().unwrap_or_default();
                                if !t.starts_with('<') {
                                    lines.push(format!("USER: {}", own(t)));
                                }
                            }
                            Some("tool_result") => {
                                let tool = b["tool_use_id"]
                                    .as_str()
                                    .and_then(|id| tools.get(id))
                                    .map(String::as_str)
                                    .unwrap_or("?");
                                let out = text_of(&b["content"]);
                                let out = out.trim();
                                if out.is_empty() {
                                    continue;
                                }
                                if b["is_error"].as_bool() == Some(true) {
                                    lines.push(format!("RESULT (error): {}", clip(out, 800)));
                                } else if !DROP.contains(&tool) {
                                    lines.push(format!("RESULT: {}", clip(out, keep_for(tool))));
                                }
                            }
                            _ => {}
                        }
                    }
                }
                _ => {}
            },
            Some("assistant") => {
                for b in content.as_array().into_iter().flatten() {
                    match b["type"].as_str() {
                        Some("text") => lines.push(format!(
                            "ASSISTANT: {}",
                            b["text"].as_str().unwrap_or_default()
                        )),
                        Some("tool_use") => {
                            let name = b["name"].as_str().unwrap_or("?").to_string();
                            if let Some(id) = b["id"].as_str() {
                                tools.insert(id.to_string(), name.clone());
                            }
                            let input = &b["input"];
                            let arg = ["file_path", "command", "pattern", "description"]
                                .iter()
                                .find_map(|k| input[*k].as_str())
                                .unwrap_or_default();
                            lines.push(format!(
                                "TOOL {name}: {}",
                                arg.chars().take(150).collect::<String>()
                            ));
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    let all = lines.join("\n");
    if all.len() <= MAX_INPUT {
        return all;
    }
    clip(&all, MAX_INPUT)
}

pub fn unread(bytes: &[u8], from: u64) -> (&[u8], u64) {
    let from = (from as usize).min(bytes.len());
    let end = bytes[from..]
        .iter()
        .rposition(|b| *b == b'\n')
        .map(|i| from + i + 1)
        .unwrap_or(from);
    (&bytes[from..end], end as u64)
}

pub fn input(task: &str, previous: Option<&Dossier>, transcript: &str) -> String {
    let current = previous
        .map(|d| {
            serde_json::to_string(&serde_json::json!({
                "summary": d.summary,
                "state": d.state,
                "decisions": d.decisions,
                "files": d.files,
                "next": d.next,
            }))
            .unwrap_or_default()
        })
        .unwrap_or_else(|| "{}".into());
    format!(
        "# Task\n{task}\n\n# Current dossier\n{current}\n\n# New part of the session\n{transcript}\n"
    )
}

pub fn parse(stdout: &[u8]) -> Result<Dossier, String> {
    let reply: Value = serde_json::from_slice(stdout).map_err(|e| e.to_string())?;
    let text = reply["result"].as_str().unwrap_or_default().trim();
    if reply["is_error"].as_bool().unwrap_or(true) {
        return Err(format!("Haiku could not write the dossier: {text}"));
    }
    let json = text
        .find('{')
        .zip(text.rfind('}'))
        .map(|(a, b)| &text[a..=b])
        .unwrap_or(text);
    let dossier: Dossier = serde_json::from_str(json).map_err(|e| e.to_string())?;
    if dossier.summary.trim().is_empty() && dossier.state.is_empty() {
        return Err("Haiku wrote an empty dossier.".into());
    }
    Ok(dossier)
}

pub fn haiku(program: &str, dir: &Path, text: &str) -> std::io::Result<std::process::Output> {
    use std::io::Write;
    use std::process::Stdio;
    let mut child = crate::accounts::command(program)?
        .current_dir(dir)
        .args([
            "-p",
            "--model",
            "haiku",
            "--effort",
            "low",
            "--output-format",
            "json",
            "--tools",
            "",
            "--strict-mcp-config",
            "--setting-sources",
            "project",
            "--no-session-persistence",
            "--system-prompt",
            PROMPT,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    child
        .stdin
        .take()
        .ok_or(std::io::ErrorKind::BrokenPipe)?
        .write_all(text.as_bytes())?;
    child.wait_with_output()
}

pub fn valid(card: &str) -> bool {
    !card.is_empty()
        && card.len() <= 64
        && card
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub fn file(dir: &Path, card: &str) -> Result<PathBuf, String> {
    if !valid(card) {
        return Err("Unknown card.".into());
    }
    Ok(dir.join(format!("{card}.json")))
}

pub fn load(dir: &Path, card: &str) -> Option<Dossier> {
    fs::read(file(dir, card).ok()?)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
}

pub fn save(dir: &Path, card: &str, dossier: &Dossier) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = file(dir, card)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(
        &tmp,
        serde_json::to_vec_pretty(dossier).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fs::rename(tmp, path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(v: Value) -> String {
        v.to_string() + "\n"
    }

    fn session() -> String {
        [
            line(serde_json::json!({"type": "user", "message": {"content": "Fix the VAT rounding"}})),
            line(serde_json::json!({"type": "user", "message": {"content": "<command-name>/clear</command-name>"}})),
            line(serde_json::json!({"type": "assistant", "message": {"content": [
                {"type": "text", "text": "Reading the totals."},
                {"type": "tool_use", "id": "r1", "name": "Read", "input": {"file_path": "src/totals.ts"}},
                {"type": "tool_use", "id": "b1", "name": "Bash", "input": {"command": "pnpm test"}},
                {"type": "tool_use", "id": "b2", "name": "Bash", "input": {"command": "git push"}}
            ]}})),
            line(serde_json::json!({"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "r1", "content": "export function totals() {}"},
                {"type": "tool_result", "tool_use_id": "b1", "content": [{"type": "text", "text": "37 passed, 3 failed"}]},
                {"type": "tool_result", "tool_use_id": "b2", "content": "rejected", "is_error": true}
            ]}})),
            line(serde_json::json!({"type": "assistant", "isSidechain": true, "message": {"content": [{"type": "text", "text": "sub-agent chatter"}]}})),
        ]
        .concat()
    }

    #[test]
    fn condenses_a_session_keeping_outputs_and_errors_but_not_file_reads() {
        let text = condense(&session());
        assert_eq!(
            text,
            "USER: Fix the VAT rounding\nASSISTANT: Reading the totals.\nTOOL Read: src/totals.ts\nTOOL Bash: pnpm test\nTOOL Bash: git push\nRESULT: 37 passed, 3 failed\nRESULT (error): rejected"
        );
    }

    #[test]
    fn keeps_only_the_user_words_of_a_resume_briefing() {
        let said = format!(
            "{BRIEFING}\"T\" in a fresh session\n\n# Dossier\nDecisions:\n- (agent) x\n\n# The user now says\n\nGo on"
        );
        let text = condense(&line(
            serde_json::json!({"type": "user", "message": {"content": said}}),
        ));
        assert_eq!(text, "USER: Go on");
    }

    #[test]
    fn clips_long_outputs_in_the_middle() {
        let long = "a".repeat(1000) + &"z".repeat(1000);
        let out = clip(&long, 1500);
        assert!(out.starts_with(&"a".repeat(1000)));
        assert!(out.contains("[… 500 chars cut …]"));
        assert!(out.ends_with(&"z".repeat(500)));
    }

    #[test]
    fn reads_only_whole_new_lines() {
        let bytes = b"one\ntwo\nthr";
        let (part, end) = unread(bytes, 0);
        assert_eq!((part, end), (&b"one\ntwo\n"[..], 8));
        let (part, end) = unread(bytes, 4);
        assert_eq!((part, end), (&b"two\n"[..], 8));
        let (part, end) = unread(bytes, 8);
        assert_eq!((part, end), (&b""[..], 8));
        assert_eq!(unread(bytes, 99).1, 11);
    }

    #[test]
    fn parses_a_reply_with_or_without_fences() {
        let reply = |text: &str| serde_json::json!({"is_error": false, "result": text}).to_string();
        let d = parse(reply("```json\n{\"summary\": \"Rounding fixed\", \"state\": [{\"text\": \"37/40 match\", \"status\": \"done\"}]}\n```").as_bytes()).unwrap();
        assert_eq!(d.summary, "Rounding fixed");
        assert_eq!(d.state[0].status, "done");
        assert!(parse(reply("{}").as_bytes()).is_err());
        assert!(
            parse(
                serde_json::json!({"is_error": true, "result": "x"})
                    .to_string()
                    .as_bytes()
            )
            .is_err()
        );
    }

    #[test]
    fn keeps_the_read_offsets_out_of_the_prompt() {
        let mut d = Dossier {
            summary: "s".into(),
            ..Default::default()
        };
        d.read.insert("abc".into(), 42);
        let text = input("Fix it", Some(&d), "USER: go");
        assert!(text.contains("\"summary\":\"s\""));
        assert!(!text.contains("42"));
        assert!(input("Fix it", None, "").contains("# Current dossier\n{}"));
    }

    #[test]
    #[ignore = "runs the real claude"]
    fn real_haiku_writes_a_dossier_from_a_real_session() {
        let path = std::env::var("DOSSIER_SESSION").expect("DOSSIER_SESSION=<a session .jsonl>");
        let text = condense(&fs::read_to_string(path).unwrap());
        let out = haiku(
            "claude",
            &std::env::temp_dir(),
            &input("Continue the task of this session", None, &text),
        )
        .unwrap();
        let d = parse(&out.stdout).unwrap();
        println!("{}", serde_json::to_string_pretty(&d).unwrap());
        assert!(!d.state.is_empty());
    }

    #[test]
    fn saves_and_loads_a_dossier_and_refuses_odd_card_ids() {
        let dir = std::env::temp_dir().join(format!("squadron-dossier-{}", std::process::id()));
        let d = Dossier {
            summary: "s".into(),
            written: 7,
            ..Default::default()
        };
        save(&dir, "c-1", &d).unwrap();
        assert_eq!(load(&dir, "c-1"), Some(d));
        assert!(file(&dir, "../x").is_err());
        assert_eq!(load(&dir, "none"), None);
        let _ = fs::remove_dir_all(dir);
    }
}
