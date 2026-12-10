use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const WALK_LIMIT: usize = 20_000;
const GREP_LIMIT: usize = 500;
const FOLDER_LIMIT: usize = 200;
const CHANGES_LIMIT: usize = 1000;
const WALK_SKIPPED: [&str; 9] = [
    "node_modules",
    "vendor",
    "bower_components",
    "venv",
    "__pycache__",
    "target",
    "dist",
    "build",
    "out",
];

#[derive(Debug, PartialEq, Serialize)]
pub struct Change {
    pub path: String,
    pub status: String,
    pub add: Option<u32>,
    pub del: Option<u32>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Hit {
    pub path: String,
    pub line: u32,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct Changes {
    pub from: String,
    pub now: String,
    pub files: Vec<Change>,
    pub hidden: usize,
}

fn git(dir: &Path) -> Command {
    let mut cmd = crate::process::command("git");
    cmd.current_dir(dir)
        .args(["--literal-pathspecs", "-c", "core.quotepath=false"]);
    cmd
}

fn run(cmd: &mut Command) -> Result<String, String> {
    let out = cmd.output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

fn walk(dir: &Path) -> Result<Vec<String>, String> {
    std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut paths = Vec::new();
    let mut queue = std::collections::VecDeque::from([String::new()]);
    'walk: while let Some(parent) = queue.pop_front() {
        let Ok(entries) = std::fs::read_dir(dir.join(&parent)) else {
            continue;
        };
        for entry in entries.flatten() {
            if paths.len() >= WALK_LIMIT {
                break 'walk;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            if !entry.file_type().is_ok_and(|t| t.is_dir()) {
                paths.push(format!("{parent}{name}"));
            } else if !name.starts_with('.') && !WALK_SKIPPED.contains(&name.as_str()) {
                let path = format!("{parent}{name}/");
                paths.push(path.clone());
                queue.push_back(path);
            }
        }
    }
    paths.sort();
    Ok(paths)
}

pub fn files(dir: &Path) -> Result<Vec<String>, String> {
    let Ok(out) = run(git(dir).args([
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "--deduplicate",
    ])) else {
        return walk(dir);
    };
    let mut paths = std::collections::BTreeSet::new();
    for file in out.lines().filter(|l| !l.is_empty()) {
        let mut end = 0;
        while let Some(i) = file[end..].find('/') {
            end += i + 1;
            paths.insert(file[..end].to_string());
        }
        paths.insert(file.to_string());
    }
    Ok(paths.into_iter().collect())
}

pub fn grep(
    dir: &Path,
    query: &str,
    case: bool,
    word: bool,
    regex: bool,
) -> Result<Vec<Hit>, String> {
    use std::io::{BufRead, Read};
    let mut scope = "--untracked";
    loop {
        let mut cmd = git(dir);
        cmd.args(["grep", "-n", "-I", "-z", "--no-color", scope])
            .arg(if regex { "-E" } else { "-F" });
        if !case {
            cmd.arg("-i");
        }
        if word {
            cmd.arg("-w");
        }
        let mut child = cmd
            .args(["-e", query, "--"])
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut hits = Vec::new();
        let out = std::io::BufReader::new(child.stdout.take().ok_or("No output.")?);
        for raw in out.split(b'\n').map_while(Result::ok) {
            let raw = String::from_utf8_lossy(&raw);
            let mut parts = raw.splitn(3, '\0');
            if let (Some(path), Some(Ok(line)), Some(text)) =
                (parts.next(), parts.next().map(str::parse), parts.next())
            {
                let text = text.chars().take(300).collect();
                hits.push(Hit {
                    path: path.into(),
                    line,
                    text,
                });
            }
            if hits.len() >= GREP_LIMIT {
                let _ = child.kill();
                break;
            }
        }
        let mut err = String::new();
        if let Some(mut stderr) = child.stderr.take() {
            let _ = stderr.read_to_string(&mut err);
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() || status.code() == Some(1) || hits.len() >= GREP_LIMIT {
            return Ok(hits);
        }
        if scope == "--untracked" && err.contains("not a git repository") {
            scope = "--no-index";
            continue;
        }
        return Err(err.trim().to_string());
    }
}

pub fn is_rev(rev: &str) -> bool {
    rev == "HEAD" || (matches!(rev.len(), 40 | 64) && rev.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn untracked(dir: &Path) -> Result<(Vec<String>, Vec<String>), String> {
    let list = |more: &[&str]| {
        run(git(dir)
            .args(["ls-files", "-z", "--others", "--exclude-standard"])
            .args(more))
    };
    let folders = list(&["--directory"])?;
    let mut counts: std::collections::HashMap<&str, usize> = folders
        .split('\0')
        .filter(|p| p.ends_with('/'))
        .map(|p| (p, 0))
        .collect();
    if counts.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }
    let files = list(&[])?;
    let owners: Vec<_> = files
        .split('\0')
        .filter(|f| !f.is_empty())
        .map(|f| {
            let folder = f
                .match_indices('/')
                .map(|(i, _)| &f[..=i])
                .find(|p| counts.contains_key(p));
            (f, folder)
        })
        .collect();
    for folder in owners.iter().filter_map(|(_, folder)| *folder) {
        *counts.get_mut(folder).unwrap() += 1;
    }
    let big = |folder: &Option<&str>| folder.is_some_and(|f| counts[f] > FOLDER_LIMIT);
    let kept = owners
        .iter()
        .filter(|(_, folder)| !big(folder))
        .map(|(file, _)| file.to_string())
        .collect();
    let mut skipped: Vec<String> = counts
        .iter()
        .filter(|(_, n)| **n > FOLDER_LIMIT)
        .map(|(f, _)| f.to_string())
        .collect();
    skipped.sort();
    Ok((skipped, kept))
}

pub fn snapshot(dir: &Path) -> Result<(String, Vec<String>), String> {
    let index = run(git(dir).args(["rev-parse", "--path-format=absolute", "--git-path", "index"]))?;
    let (skipped, kept) = untracked(dir)?;
    let id = uuid::Uuid::new_v4().simple();
    let temp = std::env::temp_dir().join(format!("squadron-index-{id}"));
    let paths = std::env::temp_dir().join(format!("squadron-paths-{id}"));
    let _ = std::fs::copy(index.trim(), &temp);
    if let (Ok(modified), Ok(copy)) = (
        std::fs::metadata(index.trim()).and_then(|m| m.modified()),
        std::fs::File::options().write(true).open(&temp),
    ) {
        let _ = copy.set_modified(modified);
    }
    let add = |args: &[&str]| run(git(dir).env("GIT_INDEX_FILE", &temp).args(args));
    let tree = if skipped.is_empty() {
        add(&["add", "-A"])
    } else {
        std::fs::write(&paths, kept.join("\0")).map_err(|e| e.to_string())?;
        let from = format!("--pathspec-from-file={}", paths.display());
        add(&["add", "-u"]).and_then(|_| {
            if kept.is_empty() {
                return Ok(String::new());
            }
            add(&["add", &from, "--pathspec-file-nul"])
        })
    }
    .and_then(|_| add(&["write-tree"]));
    let _ = std::fs::remove_file(&temp);
    let _ = std::fs::remove_file(&paths);
    Ok((tree?.trim().to_string(), skipped))
}

fn head(dir: &Path) -> String {
    let found = run(git(dir).args(["rev-parse", "--verify", "--quiet", "HEAD^{tree}"])).is_ok();
    if found { "HEAD" } else { EMPTY_TREE }.to_string()
}

fn diff(dir: &Path, args: &[&str]) -> Result<String, String> {
    run(git(dir)
        .args([
            "diff",
            "--no-renames",
            "--relative",
            "--no-color",
            "--no-ext-diff",
        ])
        .args(args))
}

pub fn changes(dir: &Path) -> Result<Changes, String> {
    let (now, skipped) = snapshot(dir)?;
    between(dir, head(dir), now, skipped)
}

#[derive(Serialize)]
pub struct Branched {
    pub changes: Changes,
    pub base: String,
    pub commits: u32,
}

pub fn base_branch(dir: &Path) -> Option<String> {
    run(git(dir).args([
        "symbolic-ref",
        "--quiet",
        "--short",
        "refs/remotes/origin/HEAD",
    ]))
    .ok()
    .map(|name| name.trim().to_string())
    .filter(|name| commit(dir, name).is_some())
    .or_else(|| {
        ["origin/main", "main", "origin/master", "master"]
            .into_iter()
            .find(|name| commit(dir, name).is_some())
            .map(str::to_string)
    })
}

#[derive(Serialize)]
pub struct Outline {
    pub base: String,
    pub subjects: Vec<String>,
    pub log: String,
}

pub fn pull_outline(dir: &Path) -> Result<Outline, String> {
    let base = base_branch(dir).ok_or("No main branch to compare with.")?;
    let range = format!("{base}..HEAD");
    let subjects = run(git(dir).args(["log", "--reverse", "--format=%s", &range]))?
        .lines()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
        .collect();
    let commits = run(git(dir).args(["log", "--reverse", "--format=%s%n%n%b", &range]))?;
    let stat =
        run(git(dir).args(["diff", "--stat", &format!("{base}...HEAD")])).unwrap_or_default();
    Ok(Outline {
        base: base.trim_start_matches("origin/").to_string(),
        subjects,
        log: format!("{commits}\n{stat}").chars().take(6000).collect(),
    })
}

pub fn branch_changes(dir: &Path) -> Result<Branched, String> {
    let base = base_branch(dir).ok_or("No main branch to compare with.")?;
    let from = run(git(dir).args(["merge-base", &base, "HEAD"]))?
        .trim()
        .to_string();
    let commits = run(git(dir).args(["rev-list", "--count", &format!("{from}..HEAD")]))
        .ok()
        .and_then(|n| n.trim().parse().ok())
        .unwrap_or(0);
    Ok(Branched {
        changes: {
            let (now, skipped) = snapshot(dir)?;
            between(dir, from, now, skipped)?
        },
        base: base.trim_start_matches("origin/").to_string(),
        commits,
    })
}

pub fn origin(dir: &Path) -> Option<String> {
    configured_origin(dir).unwrap_or_else(|| {
        run(git(dir).args(["remote", "get-url", "origin"]))
            .ok()
            .map(|url| url.trim().to_string())
    })
}

// shortcut: an insteadOf in the global gitconfig is not applied, read it too if a user relies on one.
fn configured_origin(dir: &Path) -> Option<Option<String>> {
    let dot_git = dir.join(".git");
    let git_dir = if dot_git.is_file() {
        let link = std::fs::read_to_string(&dot_git).ok()?;
        dir.join(link.strip_prefix("gitdir:")?.trim())
    } else {
        dot_git
    };
    let common = match std::fs::read_to_string(git_dir.join("commondir")) {
        Ok(rel) => git_dir.join(rel.trim()),
        Err(_) => git_dir,
    };
    let config = std::fs::read_to_string(common.join("config")).ok()?;
    let lower = config.to_lowercase();
    if lower.contains("insteadof") || lower.contains("[include") {
        return None;
    }
    Some(remote_url(&config, "origin"))
}

fn remote_url(config: &str, name: &str) -> Option<String> {
    let header = format!("[remote \"{name}\"]");
    let mut inside = false;
    config.lines().map(str::trim).find_map(|line| {
        if line.starts_with('[') {
            inside = line == header;
            return None;
        }
        let (key, value) = line.split_once('=')?;
        (inside && key.trim().eq_ignore_ascii_case("url"))
            .then(|| value.trim().trim_matches('"').to_string())
    })
}

fn commit(dir: &Path, rev: &str) -> Option<String> {
    run(git(dir).args([
        "rev-parse",
        "--verify",
        "--quiet",
        &format!("{rev}^{{commit}}"),
    ]))
    .ok()
    .map(|sha| sha.trim().to_string())
}

fn fetch(dir: &Path, branches: &[&str]) -> bool {
    let go = |names: &[&str]| {
        run(git(dir)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("SSH_ASKPASS_REQUIRE", "never")
            .args(["fetch", "--quiet", "--no-tags", "origin"])
            .args(names))
        .is_ok()
    };
    if go(branches) {
        return true;
    }
    branches.len() > 1 && branches.iter().filter(|b| !go(&[b])).count() == 0
}

#[derive(Serialize)]
pub struct Pulled {
    pub changes: Changes,
    pub ahead: u32,
    pub added: u32,
}

pub fn pull_changes(
    dir: &Path,
    base: &str,
    branch: &str,
    head: &str,
    since: Option<&str>,
) -> Result<Pulled, String> {
    let valid = |name: &str| !name.is_empty() && !name.starts_with('-');
    if !valid(base) || !valid(branch) || !head.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Unknown branch.".into());
    }
    fetch(dir, &[base, branch]);
    let head = commit(dir, head)
        .or_else(|| {
            fetch(dir, &[head]);
            commit(dir, head)
        })
        .ok_or("The pull request commit is not on this computer.")?;
    let mut target = commit(dir, &format!("origin/{base}"))
        .ok_or_else(|| format!("origin/{base} is not on this computer."))?;
    if head != target && run(git(dir).args(["merge-base", "--is-ancestor", &head, &target])).is_ok()
    {
        let into = run(git(dir).args([
            "rev-list",
            "--first-parent",
            "--ancestry-path",
            &format!("{head}..{target}"),
        ]))?;
        if let Some(merge) = into.lines().last() {
            target = format!("{merge}^");
        }
    }
    let mut from = run(git(dir).args(["merge-base", &target, &head]))?
        .trim()
        .to_string();
    let mut added = 0;
    if let Some(since) = since {
        let reviewed = if since.bytes().all(|b| b.is_ascii_hexdigit()) {
            commit(dir, since)
        } else if since
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-:.+".contains(&b))
        {
            run(git(dir).args([
                "rev-list",
                "-1",
                "--first-parent",
                &format!("--before={since}"),
                &head,
            ]))
            .ok()
            .map(|sha| sha.trim().to_string())
            .filter(|sha| !sha.is_empty())
        } else {
            None
        };
        let kept = reviewed
            .filter(|sha| run(git(dir).args(["merge-base", "--is-ancestor", sha, &head])).is_ok());
        let reviewed = kept.ok_or(
            "The commit you reviewed is no longer in the branch: it was rewritten. Here is the whole pull request.",
        )?;
        added = run(git(dir).args(["rev-list", "--count", &format!("{reviewed}..{head}")]))
            .ok()
            .and_then(|n| n.trim().parse().ok())
            .unwrap_or(0);
        from = reviewed;
    }
    let ahead = run(git(dir).args(["rev-list", "--count", &format!("{head}..HEAD")]))
        .ok()
        .and_then(|n| n.trim().parse().ok())
        .unwrap_or(0);
    Ok(Pulled {
        changes: between(dir, from, head, Vec::new())?,
        ahead,
        added,
    })
}

pub fn changed_files(dir: &Path, base: &str) -> Result<Vec<String>, String> {
    if base.is_empty() || base.starts_with('-') {
        return Err("Unknown branch.".into());
    }
    let names = diff(
        dir,
        &["--name-only", "-z", &format!("origin/{base}...HEAD")],
    )?;
    Ok(names
        .split('\0')
        .filter(|n| !n.is_empty())
        .map(str::to_string)
        .collect())
}

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Shown {
    pub new: Vec<(u32, u32)>,
    pub old: Vec<(u32, u32)>,
}

pub fn shown(dir: &Path, base: &str, path: &str) -> Result<Shown, String> {
    if base.is_empty() || base.starts_with('-') {
        return Err("Unknown branch.".into());
    }
    Ok(hunks(&diff(
        dir,
        &["-U3", &format!("origin/{base}...HEAD"), "--", path],
    )?))
}

fn hunks(patch: &str) -> Shown {
    let range = |spec: &str| {
        let mut parts = spec.get(1..)?.split(',');
        let start: u32 = parts.next()?.parse().ok()?;
        let count: u32 = parts.next().map_or(Some(1), |n| n.parse().ok())?;
        (count > 0).then(|| (start, start + count - 1))
    };
    let mut shown = Shown::default();
    for head in patch.lines().filter(|line| line.starts_with("@@ ")) {
        let mut specs = head.split(' ').skip(1);
        if let (Some(old), Some(new)) = (specs.next(), specs.next()) {
            shown.old.extend(range(old));
            shown.new.extend(range(new));
        }
    }
    shown
}

pub fn review_checkout(
    project: &Path,
    into: &Path,
    branch: &str,
    base: &str,
    head: Option<&str>,
) -> Result<(), String> {
    if [branch, base]
        .iter()
        .any(|b| b.is_empty() || b.starts_with('-'))
    {
        return Err("Unknown branch.".into());
    }
    let fetched = fetch(project, &[branch, base]) || fetch(project, &[branch]);
    let target = match head.filter(|h| !h.is_empty()) {
        Some(head) if head.len() < 7 || !head.bytes().all(|b| b.is_ascii_hexdigit()) => {
            return Err("Unknown commit.".into());
        }
        Some(head) => {
            if run(git(project).args(["cat-file", "-e", &format!("{head}^{{commit}}")])).is_err() {
                return Err(if fetched {
                    "The last commit of the pull request is not on origin yet."
                } else {
                    "Squadron could not fetch the pull request from origin."
                }
                .into());
            }
            head.to_string()
        }
        None if !fetched => {
            return Err("Squadron could not fetch the pull request from origin.".into());
        }
        None => format!("origin/{branch}"),
    };
    if into.join(".git").exists() {
        run(git(into).args(["checkout", "--quiet", "--detach", &target]))?;
    } else {
        let into = into.to_string_lossy();
        run(git(project).args(["worktree", "add", "--quiet", "--detach", &into, &target]))?;
    }
    Ok(())
}

pub fn tracked(dir: &Path, files: &[&str]) -> Option<bool> {
    run(git(dir).arg("ls-files").arg("--").args(files))
        .ok()
        .map(|out| !out.trim().is_empty())
}

pub fn drop_review_checkout(dir: &Path) -> Result<bool, String> {
    if !dir.join(".git").is_file()
        || !run(git(dir).args(["status", "--porcelain"]))?
            .trim()
            .is_empty()
    {
        return Ok(false);
    }
    let committed = run(git(dir).args(["reflog", "--format=%gs", "HEAD"]))?
        .lines()
        .any(|l| l.starts_with("commit"));
    if committed
        && !run(git(dir).args(["rev-list", "-1", "HEAD", "--not", "--remotes"]))?
            .trim()
            .is_empty()
    {
        return Ok(false);
    }
    let common = run(git(dir).args(["rev-parse", "--path-format=absolute", "--git-common-dir"]))?;
    let main = Path::new(common.trim()).parent().ok_or("No repository.")?;
    run(git(main).args(["worktree", "remove", &dir.to_string_lossy()]))?;
    Ok(true)
}

pub fn drop_merged_worktree(dir: &Path, branch: &str, head: &str) -> Result<(), String> {
    if !dir.join(".git").is_file() {
        return Err(format!("{} is not a linked worktree.", dir.display()));
    }
    if [branch, head]
        .iter()
        .any(|s| s.is_empty() || s.starts_with('-'))
    {
        return Err("Unknown branch or commit.".into());
    }
    if run(git(dir).args(["symbolic-ref", "--short", "HEAD"]))?.trim() != branch {
        return Err(format!("The worktree is no longer on {branch}."));
    }
    if !run(git(dir).args(["status", "--porcelain"]))?
        .trim()
        .is_empty()
    {
        return Err("The worktree has uncommitted changes.".into());
    }
    let quiet = |at: &Path, args: &[&str]| {
        let _ = git(at)
            .args(args)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes")
            .output();
    };
    if run(git(dir).args(["cat-file", "-e", &format!("{head}^{{commit}}")])).is_err() {
        quiet(dir, &["fetch", "--quiet", "origin", head]);
    }
    run(git(dir).args(["merge-base", "--is-ancestor", "HEAD", head]))
        .map_err(|_| format!("{branch} has commits the merged pull request does not have."))?;
    let common = run(git(dir).args(["rev-parse", "--path-format=absolute", "--git-common-dir"]))?;
    let main = Path::new(common.trim()).parent().ok_or("No repository.")?;
    run(git(main).args(["worktree", "remove", &dir.to_string_lossy()]))?;
    run(git(main).args(["branch", "-D", branch]))?;
    Ok(())
}

pub fn worktree_of(project: &Path, dir: &Path) -> Result<Option<PathBuf>, String> {
    let refused = || {
        format!(
            "{} is neither the project nor one of its git worktrees.",
            dir.display()
        )
    };
    if !dir.is_absolute() {
        return Err(refused());
    }
    let real = dir.canonicalize().map_err(|_| refused())?;
    let home = project.canonicalize().map_err(|e| e.to_string())?;
    if real == home {
        return Ok(None);
    }
    if !real.join(".git").exists() {
        return Err(format!("{} is not a git checkout.", dir.display()));
    }
    let listed = |at: &Path| -> Vec<PathBuf> {
        run(git(at).args(["worktree", "list", "--porcelain"]))
            .unwrap_or_default()
            .lines()
            .filter_map(|l| l.strip_prefix("worktree "))
            .filter_map(|p| Path::new(p).canonicalize().ok())
            .collect()
    };
    let inside = if run(git(&home).args(["rev-parse", "--git-dir"])).is_ok() {
        listed(&home).contains(&real)
    } else {
        let own = listed(&real);
        own.contains(&real) && own.first().is_some_and(|main| main.starts_with(&home))
    };
    if !inside {
        return Err(refused());
    }
    // canonicalize adds \\?\ on Windows, which the paths Claude Code reports never have.
    let shown = real
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_string();
    Ok(Some(PathBuf::from(shown)))
}

pub fn restore_review_checkout(project: &Path, into: &Path, head: &str) -> Result<(), String> {
    if into.join(".git").exists() {
        return Ok(());
    }
    if head.is_empty() || head.starts_with('-') {
        return Err("Unknown commit.".into());
    }
    let into = into.to_string_lossy();
    run(git(project).args(["worktree", "add", "--quiet", "--detach", &into, head]))?;
    Ok(())
}

fn between(dir: &Path, from: String, now: String, folders: Vec<String>) -> Result<Changes, String> {
    let names = diff(dir, &["--name-status", "-z", &from, &now])?;
    let stats = diff(dir, &["--numstat", "-z", &from, &now])?;
    let mut counts = std::collections::HashMap::new();
    for record in stats.split('\0').filter(|r| !r.is_empty()) {
        let mut parts = record.splitn(3, '\t');
        let (Some(add), Some(del), Some(path)) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        counts.insert(path, (add.parse().ok(), del.parse().ok()));
    }
    let fields: Vec<&str> = names.split('\0').collect();
    let mut files: Vec<Change> = folders
        .into_iter()
        .map(|path| Change {
            path,
            status: "A".into(),
            add: None,
            del: None,
        })
        .collect();
    files.extend(
        fields
            .chunks(2)
            .filter(|pair| pair.len() == 2 && !pair[1].is_empty())
            .map(|pair| {
                let (add, del) = counts.get(pair[1]).copied().unwrap_or((None, None));
                Change {
                    path: pair[1].to_string(),
                    status: pair[0].chars().take(1).collect(),
                    add,
                    del,
                }
            }),
    );
    let hidden = files.len().saturating_sub(CHANGES_LIMIT);
    files.truncate(CHANGES_LIMIT);
    Ok(Changes {
        from,
        now,
        files,
        hidden,
    })
}

pub fn show(dir: &Path, rev: &str, path: &str) -> Result<Option<String>, String> {
    if !is_rev(rev) {
        return Err("Unknown revision.".into());
    }
    Ok(run(git(dir).args(["show", &format!("{rev}:./{path}")])).ok())
}

pub fn patch(dir: &Path, from: &str, now: &str, path: &str) -> Result<String, String> {
    if !is_rev(from) || !is_rev(now) {
        return Err("Unknown revision.".into());
    }
    diff(dir, &["-U3", from, now, "--", path])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn reads_the_origin_of_a_checkout_and_of_its_worktrees_without_git() {
        let dir = std::env::temp_dir().join(format!("squadron-origin-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let repo = dir.join("repo");
        fs::create_dir_all(repo.join(".git/worktrees/wt")).unwrap();
        fs::write(
            repo.join(".git/config"),
            "[core]\n\turl = nope\n[remote \"upstream\"]\n\turl = git@x:a/up.git\n[remote \"origin\"]\n\tURL = \"git@github.com:a/b.git\"\n\turl = second\n",
        )
        .unwrap();
        fs::write(repo.join(".git/worktrees/wt/commondir"), "../..\n").unwrap();
        let wt = dir.join("wt");
        fs::create_dir_all(&wt).unwrap();
        fs::write(
            wt.join(".git"),
            format!("gitdir: {}\n", repo.join(".git/worktrees/wt").display()),
        )
        .unwrap();
        let want = Some(Some("git@github.com:a/b.git".to_string()));
        assert_eq!(configured_origin(&repo), want);
        assert_eq!(configured_origin(&wt), want);
        fs::write(
            repo.join(".git/config"),
            "[remote \"upstream\"]\n\turl = u\n",
        )
        .unwrap();
        assert_eq!(configured_origin(&repo), Some(None));
        fs::write(
            repo.join(".git/config"),
            "[url \"git@github.com:\"]\n\tinsteadOf = gh:\n",
        )
        .unwrap();
        assert_eq!(configured_origin(&repo), None);
        assert_eq!(configured_origin(&dir), None);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reads_the_lines_each_hunk_shows() {
        let patch = "diff --git a/a.php b/a.php\n--- a/a.php\n+++ b/a.php\n@@ -15,6 +15,9 @@ class A\n x\n@@ -40 +43,0 @@\n-y\n@@ -0,0 +1,97 @@\n+z\n";
        assert_eq!(
            hunks(patch),
            Shown {
                new: vec![(15, 23), (1, 97)],
                old: vec![(15, 20), (40, 40)],
            }
        );
    }

    #[test]
    fn files_of_a_folder_without_git_skip_hidden_dependency_and_build_folders() {
        let dir = std::env::temp_dir().join(format!("squadron-walk-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        for sub in [
            "src/lib",
            ".git",
            ".cache",
            "node_modules/a",
            "vendor",
            "target",
        ] {
            fs::create_dir_all(dir.join(sub)).unwrap();
            fs::write(dir.join(sub).join("x.txt"), "x").unwrap();
        }
        fs::write(dir.join("README.md"), "x").unwrap();
        fs::write(dir.join(".env"), "x").unwrap();
        assert_eq!(
            files(&dir).unwrap(),
            [".env", "README.md", "src/", "src/lib/", "src/lib/x.txt"]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn grep_finds_lines_in_tracked_and_untracked_files_and_outside_git() {
        let dir = std::env::temp_dir().join(format!("squadron-grep-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).unwrap();
        fs::write(dir.join("src/a.ts"), "one\nopenFile(x)\n").unwrap();
        fs::write(dir.join("b.txt"), "OpenFiles\n").unwrap();
        let hit = |path: &str, line, text: &str| Hit {
            path: path.into(),
            line,
            text: text.into(),
        };
        assert_eq!(
            grep(&dir, "openfile", false, false, false).unwrap(),
            [
                hit("b.txt", 1, "OpenFiles"),
                hit("src/a.ts", 2, "openFile(x)")
            ]
        );
        run(git(&dir).args(["init", "-q"])).unwrap();
        fs::write(dir.join(".gitignore"), "b.txt\n").unwrap();
        assert_eq!(
            grep(&dir, "open.ile\\(", true, false, true).unwrap(),
            [hit("src/a.ts", 2, "openFile(x)")]
        );
        assert!(grep(&dir, "openFile", true, true, false).unwrap().len() == 1);
        assert!(
            grep(&dir, "nothing", true, false, false)
                .unwrap()
                .is_empty()
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn branch_changes_cover_commits_and_uncommitted_work_since_main() {
        let dir = std::env::temp_dir().join(format!("squadron-branch-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let sh = |args: &[&str]| run(git(&dir).args(args)).unwrap();
        sh(&["init", "-q", "-b", "main"]);
        sh(&["config", "user.email", "t@t"]);
        sh(&["config", "user.name", "t"]);
        let commit = |file: &str| {
            fs::write(dir.join(file), "x\n").unwrap();
            sh(&["add", "-A"]);
            sh(&["-c", "commit.gpgsign=false", "commit", "-qnm", file]);
        };
        commit("base.txt");
        sh(&["checkout", "-qb", "feat"]);
        commit("one.txt");
        commit("two.txt");
        fs::write(dir.join("draft.txt"), "y\n").unwrap();
        let found = branch_changes(&dir).unwrap();
        let paths: Vec<&str> = found
            .changes
            .files
            .iter()
            .map(|f| f.path.as_str())
            .collect();
        assert_eq!((found.base.as_str(), found.commits), ("main", 2));
        assert_eq!(paths, ["draft.txt", "one.txt", "two.txt"]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_merged_pull_request_still_shows_its_changes_once_its_branch_is_gone() {
        let root = std::env::temp_dir().join(format!("squadron-merged-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (remote, local) = (root.join("remote"), root.join("local"));
        fs::create_dir_all(&remote).unwrap();
        let sh = |dir: &Path, args: &[&str]| run(git(dir).args(args)).unwrap();
        sh(&remote, &["init", "-q", "-b", "main"]);
        sh(&remote, &["config", "user.email", "t@t"]);
        sh(&remote, &["config", "user.name", "t"]);
        let commit = |file: &str| {
            fs::write(remote.join(file), "x\n").unwrap();
            sh(&remote, &["add", "-A"]);
            sh(
                &remote,
                &["-c", "commit.gpgsign=false", "commit", "-qnm", file],
            );
        };
        commit("base.txt");
        sh(&remote, &["checkout", "-qb", "feat"]);
        commit("one.txt");
        let head = sh(&remote, &["rev-parse", "HEAD"]).trim().to_string();
        sh(&remote, &["checkout", "-q", "main"]);
        commit("other.txt");
        sh(
            &remote,
            &[
                "-c",
                "commit.gpgsign=false",
                "merge",
                "-q",
                "--no-ff",
                "-m",
                "merge",
                "feat",
            ],
        );
        sh(&remote, &["branch", "-qD", "feat"]);
        commit("after.txt");
        sh(
            &root,
            &[
                "clone",
                "-q",
                remote.to_str().unwrap(),
                local.to_str().unwrap(),
            ],
        );
        let found = pull_changes(&local, "main", "feat", &head, None).unwrap();
        let paths: Vec<&str> = found
            .changes
            .files
            .iter()
            .map(|f| f.path.as_str())
            .collect();
        assert_eq!(paths, ["one.txt"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn diffs_a_linked_worktree_apart_from_the_main_checkout() {
        let root = std::env::temp_dir().join(format!("squadron-gitwt-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let main = root.join("main");
        let tree = root.join("main/.worktrees/T70");
        fs::create_dir_all(&main).unwrap();
        let sh = |dir: &Path, args: &[&str]| run(git(dir).args(args)).unwrap();
        sh(&main, &["init", "-q"]);
        sh(&main, &["config", "user.email", "t@t"]);
        sh(&main, &["config", "user.name", "t"]);
        fs::write(main.join(".gitignore"), ".worktrees/\n").unwrap();
        fs::write(main.join("a.txt"), "one\n").unwrap();
        sh(&main, &["add", "-A"]);
        sh(
            &main,
            &["-c", "commit.gpgsign=false", "commit", "-qnm", "init"],
        );
        sh(
            &main,
            &[
                "worktree",
                "add",
                "-q",
                tree.to_str().unwrap(),
                "-b",
                "ia/T70",
            ],
        );
        fs::write(tree.join("a.txt"), "one\ntwo\n").unwrap();
        fs::write(tree.join("b.txt"), "new\n").unwrap();

        let paths = |dir: &Path| -> Vec<String> {
            changes(dir)
                .unwrap()
                .files
                .into_iter()
                .map(|f| f.path)
                .collect()
        };
        assert_eq!(paths(&tree), ["a.txt", "b.txt"]);
        assert!(paths(&main).is_empty());
        assert_eq!(crate::projects::branch(&tree).as_deref(), Some("ia/T70"));
    }

    #[test]
    fn accepts_only_the_project_and_its_own_worktrees() {
        let root = std::env::temp_dir().join(format!("squadron-own-wt-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let sh = |dir: &Path, args: &[&str]| run(git(dir).args(args)).unwrap();
        let repo = |dir: &Path| {
            fs::create_dir_all(dir.join("sub")).unwrap();
            sh(dir, &["init", "-q"]);
            fs::write(dir.join("sub/a.txt"), "a").unwrap();
            sh(dir, &["add", "-A"]);
            sh(
                dir,
                &[
                    "-c",
                    "user.name=t",
                    "-c",
                    "user.email=t@t",
                    "-c",
                    "commit.gpgsign=false",
                    "commit",
                    "-qnm",
                    "init",
                ],
            );
        };
        let main = root.join("main");
        let tree = root.join("elsewhere/tree");
        let foreign = root.join("foreign");
        let multi = root.join("multi");
        let nested = multi.join("a");
        let nested_tree = root.join("nested-tree");
        repo(&main);
        repo(&foreign);
        repo(&nested);
        fs::create_dir_all(root.join("elsewhere")).unwrap();
        sh(&main, &["worktree", "add", "-q", tree.to_str().unwrap()]);
        sh(
            &nested,
            &["worktree", "add", "-q", nested_tree.to_str().unwrap()],
        );
        std::os::unix::fs::symlink(&tree, root.join("link")).unwrap();
        let real = tree.canonicalize().unwrap();

        assert_eq!(worktree_of(&main, &tree), Ok(Some(real.clone())));
        assert_eq!(
            worktree_of(&main, &root.join("link")),
            Ok(Some(real.clone()))
        );
        assert_eq!(
            worktree_of(&main, &main.join("../elsewhere/tree/")),
            Ok(Some(real.clone()))
        );
        assert_eq!(worktree_of(&main.join("sub"), &tree), Ok(Some(real)));
        assert_eq!(worktree_of(&main, &main), Ok(None));
        assert_eq!(worktree_of(&main, &main.join("sub/..")), Ok(None));
        assert!(worktree_of(&main, &foreign).is_err());
        assert!(worktree_of(&main, &main.join("sub")).is_err());
        assert!(worktree_of(&main, Path::new("elsewhere/tree")).is_err());
        assert!(worktree_of(&main, &root.join("missing")).is_err());
        assert_eq!(worktree_of(&main.join("sub"), &main.join("sub/")), Ok(None));
        assert_eq!(
            worktree_of(&main.join("sub"), &main.join("sub/../sub")),
            Ok(None)
        );
        assert_eq!(worktree_of(&multi, &multi), Ok(None));
        assert!(worktree_of(&multi, &nested_tree).is_ok_and(|d| d.is_some()));
        assert!(worktree_of(&multi, &foreign).is_err());
        assert!(worktree_of(&main, &nested_tree).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn drops_the_worktree_and_branch_of_a_merged_pull_request_only_when_nothing_would_be_lost() {
        let root = std::env::temp_dir().join(format!("squadron-merged-wt-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let main = root.join("main");
        let tree = root.join("tree");
        fs::create_dir_all(&main).unwrap();
        let sh = |dir: &Path, args: &[&str]| run(git(dir).args(args)).unwrap();
        let commit = |dir: &Path, file: &str| {
            fs::write(dir.join(file), file).unwrap();
            sh(dir, &["add", "-A"]);
            sh(dir, &["-c", "commit.gpgsign=false", "commit", "-qnm", file]);
            sh(dir, &["rev-parse", "HEAD"]).trim().to_string()
        };
        sh(&main, &["init", "-q"]);
        sh(&main, &["config", "user.email", "t@t"]);
        sh(&main, &["config", "user.name", "t"]);
        commit(&main, "a.txt");
        sh(
            &main,
            &[
                "worktree",
                "add",
                "-q",
                tree.to_str().unwrap(),
                "-b",
                "feat",
            ],
        );
        let head = commit(&tree, "b.txt");
        let origin = root.join("origin.git");
        sh(&root, &["init", "-q", "--bare", origin.to_str().unwrap()]);
        sh(
            &main,
            &["remote", "add", "origin", origin.to_str().unwrap()],
        );
        sh(&tree, &["push", "-q", "origin", "feat"]);

        fs::write(tree.join("dirty.txt"), "x").unwrap();
        assert!(drop_merged_worktree(&tree, "feat", &head).is_err());
        fs::remove_file(tree.join("dirty.txt")).unwrap();
        commit(&tree, "c.txt");
        assert!(drop_merged_worktree(&tree, "feat", &head).is_err());
        sh(&tree, &["reset", "-q", "--hard", &head]);
        assert!(drop_merged_worktree(&tree, "other", &head).is_err());
        assert!(tree.exists());

        drop_merged_worktree(&tree, "feat", &head).unwrap();
        assert!(!tree.exists());
        assert!(sh(&main, &["branch", "--list", "feat"]).trim().is_empty());
        assert!(!sh(&origin, &["branch", "--list", "feat"]).trim().is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn diffs_everything_not_committed() {
        let dir = std::env::temp_dir().join(format!("squadron-git-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).unwrap();
        let sh = |args: &[&str]| run(git(&dir).args(args)).unwrap();
        sh(&["init", "-q"]);
        sh(&["config", "user.email", "t@t"]);
        sh(&["config", "user.name", "t"]);
        fs::write(dir.join("src/a.php"), "one\ntwo\n").unwrap();
        fs::write(dir.join("gone.txt"), "x\n").unwrap();
        fs::write(dir.join(".gitignore"), "cache/\n").unwrap();
        sh(&["add", "-A"]);
        sh(&["-c", "commit.gpgsign=false", "commit", "-qnm", "init"]);
        let (base, _) = snapshot(&dir).unwrap();
        assert!(is_rev(&base));

        fs::write(dir.join("committed.txt"), "done\n").unwrap();
        sh(&["add", "committed.txt"]);
        sh(&[
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-qnm",
            "agent commit",
        ]);
        fs::write(dir.join("src/a.php"), "one\n2\nthree\n").unwrap();
        sh(&["add", "src/a.php"]);
        fs::remove_file(dir.join("gone.txt")).unwrap();
        fs::write(dir.join("new.md"), "hi\n").unwrap();
        fs::create_dir(dir.join("cache")).unwrap();
        fs::write(dir.join("cache/x"), "ignored\n").unwrap();

        let found = changes(&dir).unwrap();
        let summary: Vec<_> = found
            .files
            .iter()
            .map(|c| (c.path.as_str(), c.status.as_str(), c.add, c.del))
            .collect();
        assert_eq!(
            summary,
            [
                ("gone.txt", "D", Some(0), Some(1)),
                ("new.md", "A", Some(1), Some(0)),
                ("src/a.php", "M", Some(2), Some(1)),
            ]
        );
        let text = patch(&dir, &found.from, &found.now, "src/a.php").unwrap();
        assert!(text.contains("-two\n+2\n+three"));

        assert_eq!(
            show(&dir, &base, "src/a.php").unwrap().as_deref(),
            Some("one\ntwo\n")
        );
        assert_eq!(
            show(&dir.join("src"), &base, "a.php").unwrap().as_deref(),
            Some("one\ntwo\n")
        );
        assert_eq!(show(&dir, &base, "new.md").unwrap(), None);

        let sub = changes(&dir.join("src")).unwrap();
        assert_eq!(sub.files.len(), 1);
        assert_eq!(sub.files[0].path, "a.php");
        assert!(patch(&dir, "--output=/tmp/x", &found.now, "a").is_err());
        assert!(snapshot(&std::env::temp_dir().join("squadron-not-a-repo")).is_err());
    }

    #[test]
    fn a_big_untracked_folder_comes_back_as_one_entry_and_the_list_is_capped() {
        let dir = std::env::temp_dir().join("squadron-git-big-untracked");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("big/deep")).unwrap();
        fs::create_dir_all(dir.join("small")).unwrap();
        let sh = |args: &[&str]| run(git(&dir).args(args)).unwrap();
        sh(&["init", "-q"]);
        fs::write(dir.join("kept.txt"), "one\n").unwrap();
        sh(&["add", "-A"]);
        sh(&[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-qnm",
            "init",
        ]);
        fs::write(dir.join("kept.txt"), "two\n").unwrap();
        fs::write(dir.join("small/a.txt"), "a\n").unwrap();
        for i in 0..=FOLDER_LIMIT {
            fs::write(dir.join(format!("big/deep/f{i}")), "x").unwrap();
        }
        let found = changes(&dir).unwrap();
        let summary: Vec<_> = found
            .files
            .iter()
            .map(|c| (c.path.as_str(), c.status.as_str()))
            .collect();
        assert_eq!(
            summary,
            [("big/", "A"), ("kept.txt", "M"), ("small/a.txt", "A")]
        );
        assert_eq!(found.hidden, 0);

        fs::remove_dir_all(dir.join("big")).unwrap();
        for i in 2..CHANGES_LIMIT {
            fs::write(dir.join(format!("f{i}")), "x").unwrap();
        }
        let full = changes(&dir).unwrap();
        assert_eq!((full.files.len(), full.hidden), (CHANGES_LIMIT, 0));
        fs::write(dir.join("f-last"), "x").unwrap();
        let capped = changes(&dir).unwrap();
        assert_eq!((capped.files.len(), capped.hidden), (CHANGES_LIMIT, 1));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_review_checkout_goes_away_unless_it_holds_changes_or_unpushed_commits() {
        let root = std::env::temp_dir().join(format!("squadron-review-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (origin, project) = (root.join("origin"), root.join("project"));
        fs::create_dir_all(&origin).unwrap();
        let commit = |dir: &Path, name: &str| {
            fs::write(dir.join(name), name).unwrap();
            run(git(dir).args(["add", name])).unwrap();
            run(git(dir).args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-qm",
                name,
            ]))
            .unwrap();
        };
        run(git(&origin).args(["init", "-q", "-b", "main"])).unwrap();
        commit(&origin, "a");
        run(git(&root).args(["clone", "-q", &origin.to_string_lossy(), "project"])).unwrap();
        let review = root.join("reviews").join("project-1");
        fs::create_dir_all(review.parent().unwrap()).unwrap();
        run(git(&project).args([
            "worktree",
            "add",
            "-q",
            "--detach",
            &review.to_string_lossy(),
            "origin/main",
        ]))
        .unwrap();

        fs::write(review.join("a"), "changed").unwrap();
        assert!(!drop_review_checkout(&review).unwrap());
        run(git(&review).args(["checkout", "-q", "a"])).unwrap();
        commit(&review, "fix");
        assert!(!drop_review_checkout(&review).unwrap());
        run(git(&review).args(["checkout", "-q", "--detach", "origin/main"])).unwrap();
        run(git(&project).args(["worktree", "remove", "--force", &review.to_string_lossy()]))
            .unwrap();

        let head = run(git(&project).args(["rev-parse", "origin/main"])).unwrap();
        restore_review_checkout(&project, &review, head.trim()).unwrap();
        assert!(drop_review_checkout(&review).unwrap());
        assert!(!review.exists());

        commit(&origin, "b");
        let first = head.trim();
        review_checkout(&project, &review, "main", "main", Some(first)).unwrap();
        assert_eq!(
            run(git(&review).args(["rev-parse", "HEAD"]))
                .unwrap()
                .trim(),
            first
        );
        let last = run(git(&origin).args(["rev-parse", "HEAD"])).unwrap();
        review_checkout(&project, &review, "main", "main", Some(last.trim())).unwrap();
        assert_eq!(
            run(git(&review).args(["rev-parse", "HEAD"]))
                .unwrap()
                .trim(),
            last.trim()
        );
        assert!(
            review_checkout(&project, &review, "main", "main", Some("0123456789abcdef")).is_err()
        );
        run(git(&project).args(["remote", "set-url", "origin", "/nowhere"])).unwrap();
        assert!(review_checkout(&project, &review, "main", "main", None).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
