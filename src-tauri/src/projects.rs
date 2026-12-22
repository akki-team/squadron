use serde::{Deserialize, Deserializer, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Defaults {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub advisor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
}

impl Defaults {
    pub fn is_empty(&self) -> bool {
        self.model.is_none()
            && self.effort.is_none()
            && self.mode.is_none()
            && self.advisor.is_none()
            && self.account.is_none()
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Project {
    pub name: String,
    pub path: PathBuf,
    #[serde(default)]
    pub rules: Vec<String>,
    #[serde(default)]
    pub cards: Vec<Card>,
    #[serde(default)]
    pub color: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub icon: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub image: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub backdrop: String,
    #[serde(default)]
    pub pinned: bool,
    #[serde(
        default,
        alias = "tab_hidden",
        deserialize_with = "closed_at",
        skip_serializing_if = "is_zero"
    )]
    pub tab_closed_at: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub own_tab: bool,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub group: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub runs_off: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub runs_quiet: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub runs_hidden: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items_hidden: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub repository: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub review_prompt: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub auto_review: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub skip_pulls: Vec<String>,
    #[serde(default, skip_serializing_if = "Defaults::is_empty")]
    pub defaults: Defaults,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trust: Option<crate::trust::Trust>,
}

fn is_zero(at: &u64) -> bool {
    *at == 0
}

fn closed_at<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Closed {
        Hidden(bool),
        At(u64),
    }
    Ok(match Closed::deserialize(deserializer)? {
        Closed::Hidden(true) => std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(1, |d| d.as_millis() as u64),
        Closed::Hidden(false) => 0,
        Closed::At(at) => at,
    })
}

impl Project {
    pub fn set_tab(&mut self, pinned: Option<bool>, own_tab: Option<bool>, closed_at: Option<u64>) {
        if let Some(own_tab) = own_tab {
            self.own_tab = own_tab;
        }
        if let Some(pinned) = pinned.or(own_tab.filter(|own| *own)) {
            self.pinned = pinned;
            if pinned {
                self.tab_closed_at = 0;
            }
        }
        if let Some(at) = closed_at {
            self.tab_closed_at = at;
            self.pinned &= at == 0;
        }
        self.own_tab &= self.pinned;
    }
}

#[derive(Deserialize)]
pub struct Edit {
    pub name: Option<String>,
    pub color: Option<String>,
    pub icon: Option<String>,
    pub image: Option<String>,
    pub backdrop: Option<String>,
    pub pinned: Option<bool>,
    pub tab_closed_at: Option<u64>,
    pub own_tab: Option<bool>,
    pub runs: Option<bool>,
    pub runs_notify: Option<bool>,
    pub runs_hidden: Option<Vec<String>>,
    pub items_hidden: Option<Vec<String>>,
    pub repository: Option<String>,
    pub review_prompt: Option<String>,
    pub auto_review: Option<bool>,
    pub skip_pulls: Option<Vec<String>>,
    pub defaults: Option<Defaults>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Group {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub parent: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub color: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub icon: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub image: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub tab: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub label: String,
}

#[derive(Default, Deserialize)]
pub struct Look {
    pub color: Option<String>,
    pub icon: Option<String>,
    pub image: Option<String>,
    pub tab: Option<bool>,
    pub pinned: Option<bool>,
    pub label: Option<String>,
}

pub fn load_groups(file: &Path) -> Vec<Group> {
    let Ok(text) = fs::read_to_string(file) else {
        return Vec::new();
    };
    serde_json::from_str(&text).unwrap_or_else(|e| {
        log::error!("{} is unreadable ({e}), set aside as .bak", file.display());
        let _ = fs::rename(file, file.with_extension("json.bak"));
        Vec::new()
    })
}

pub fn save_groups(file: &Path, groups: &[Group]) -> io::Result<()> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(groups)?)?;
    fs::rename(tmp, file)
}

fn within(groups: &[Group], id: &str, ancestor: &str) -> bool {
    let mut at = id;
    for _ in 0..=groups.len() {
        if at == ancestor {
            return true;
        }
        match groups.iter().find(|g| g.id == at) {
            Some(group) if !group.parent.is_empty() => at = &group.parent,
            _ => return false,
        }
    }
    false
}

pub fn check_group(groups: &[Group], id: &str) -> Result<(), String> {
    if id.is_empty() || groups.iter().any(|g| g.id == id) {
        Ok(())
    } else {
        Err("Unknown group.".into())
    }
}

pub fn add_group(
    groups: &mut Vec<Group>,
    id: String,
    name: &str,
    parent: String,
) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the group a name.".into());
    }
    if id.is_empty() || groups.iter().any(|g| g.id == id) {
        return Err("This group already exists.".into());
    }
    check_group(groups, &parent)?;
    groups.push(Group {
        id,
        name: name.into(),
        parent,
        ..Group::default()
    });
    Ok(())
}

pub fn edit_group(
    groups: &mut [Group],
    id: &str,
    name: Option<&str>,
    parent: Option<String>,
) -> Result<(), String> {
    if let Some(parent) = &parent {
        check_group(groups, parent)?;
        if within(groups, parent, id) {
            return Err("A group cannot go inside itself.".into());
        }
    }
    let group = groups
        .iter_mut()
        .find(|g| g.id == id)
        .ok_or("Unknown group.")?;
    if let Some(name) = name.map(str::trim) {
        if name.is_empty() {
            return Err("The group needs a name.".into());
        }
        group.name = name.into();
    }
    if let Some(parent) = parent {
        group.parent = parent;
    }
    Ok(())
}

pub fn check_backdrop(backdrop: String) -> Result<String, String> {
    let hex = backdrop
        .strip_prefix('#')
        .is_some_and(|h| matches!(h.len(), 3 | 6) && h.chars().all(|c| c.is_ascii_hexdigit()));
    if hex || matches!(backdrop.as_str(), "" | "none" | "light" | "dark") {
        Ok(backdrop)
    } else {
        Err("Unknown logo background.".into())
    }
}

pub fn check_image(image: String) -> Result<String, String> {
    if image.is_empty() || image.starts_with("data:image/") {
        Ok(image)
    } else {
        Err("The image must be a data URL.".into())
    }
}

pub fn restyle_group(groups: &mut [Group], id: &str, look: Look) -> Result<(), String> {
    let group = groups
        .iter_mut()
        .find(|g| g.id == id)
        .ok_or("Unknown group.")?;
    if let Some(label) = look.label {
        if !["", "top", "low"].contains(&label.as_str()) {
            return Err("Unknown label.".into());
        }
        group.label = label;
    }
    if let Some(image) = look.image {
        group.image = check_image(image)?;
    }
    if let Some(color) = look.color {
        group.color = color;
    }
    if let Some(icon) = look.icon {
        group.icon = icon;
    }
    if let Some(tab) = look.tab {
        group.tab = tab;
    }
    if let Some(pinned) = look.pinned {
        group.pinned = pinned;
    }
    Ok(())
}

pub fn dissolve(groups: &mut Vec<Group>, list: &mut [Project], id: &str) -> Result<(), String> {
    let above = groups
        .iter()
        .find(|g| g.id == id)
        .ok_or("Unknown group.")?
        .parent
        .clone();
    for group in groups.iter_mut().filter(|g| g.parent == id) {
        group.parent = above.clone();
    }
    for project in list.iter_mut().filter(|p| p.group == id) {
        project.group = above.clone();
    }
    groups.retain(|g| g.id != id);
    Ok(())
}

pub fn place(
    groups: &[Group],
    list: &mut [Project],
    paths: &[PathBuf],
    group: &str,
) -> Result<(), String> {
    check_group(groups, group)?;
    for project in list.iter_mut().filter(|p| paths.contains(&p.path)) {
        project.group = group.into();
    }
    Ok(())
}

pub fn reorder(list: &mut [Project], paths: &[PathBuf]) {
    list.sort_by_key(|p| {
        paths
            .iter()
            .position(|q| *q == p.path)
            .unwrap_or(usize::MAX)
    });
}

pub fn order_groups(groups: &mut [Group], ids: &[String]) {
    groups.sort_by_key(|g| ids.iter().position(|id| *id == g.id).unwrap_or(usize::MAX));
}

pub const COLORS: [&str; 6] = [
    "#A78BFA", "#2DD4BF", "#F472B6", "#60A5FA", "#A3E635", "#FACC15",
];

pub fn paint(list: &mut [Project]) -> bool {
    let mut changed = false;
    for i in 0..list.len() {
        if !list[i].color.is_empty() {
            continue;
        }
        let used = |c: &str| list.iter().filter(|p| p.color == c).count();
        let color = COLORS.iter().min_by_key(|c| used(c)).unwrap().to_string();
        list[i].color = color;
        changed = true;
    }
    changed
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Column {
    Todo,
    Progress,
    Review,
    Done,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Card {
    pub id: String,
    #[serde(default)]
    pub key: String,
    pub title: String,
    #[serde(default)]
    pub prompt: String,
    #[serde(default)]
    pub goal: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<PathBuf>,
    pub column: Column,
    #[serde(default)]
    pub agent: Option<String>,
    #[serde(default)]
    pub auto: Option<Column>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
}

#[derive(Serialize)]
pub struct Folder {
    pub name: String,
    pub path: PathBuf,
    pub rules: Vec<String>,
    pub cards: Vec<Card>,
    pub color: String,
    pub icon: String,
    pub image: String,
    pub backdrop: String,
    pub pinned: bool,
    pub tab_closed_at: u64,
    pub own_tab: bool,
    pub group: String,
    pub runs: bool,
    pub runs_notify: bool,
    pub runs_hidden: Vec<String>,
    pub items_hidden: Vec<String>,
    pub repository: String,
    pub review_prompt: String,
    pub auto_review: bool,
    pub skip_pulls: Vec<String>,
    pub defaults: Defaults,
    pub trusted: bool,
    pub exists: bool,
    pub git: bool,
    pub branch: Option<String>,
}

impl Folder {
    pub fn of(project: &Project) -> Self {
        let path = &project.path;
        Self {
            name: project.name.clone(),
            path: path.clone(),
            rules: project.rules.clone(),
            cards: project.cards.clone(),
            color: project.color.clone(),
            icon: project.icon.clone(),
            image: project.image.clone(),
            backdrop: project.backdrop.clone(),
            pinned: project.pinned,
            tab_closed_at: project.tab_closed_at,
            own_tab: project.own_tab,
            group: project.group.clone(),
            runs: !project.runs_off,
            runs_notify: !project.runs_quiet,
            runs_hidden: project.runs_hidden.clone(),
            items_hidden: project.items_hidden.clone(),
            repository: project.repository.clone(),
            review_prompt: project.review_prompt.clone(),
            auto_review: project.auto_review,
            skip_pulls: project.skip_pulls.clone(),
            defaults: project.defaults.clone(),
            trusted: crate::trust::check(project.trust.as_ref(), path).state
                == crate::trust::State::Trusted,
            exists: path.is_dir(),
            git: path.join(".git").exists(),
            branch: branch(path),
        }
    }
}

pub fn load(file: &Path) -> Vec<Project> {
    let Ok(text) = fs::read_to_string(file) else {
        return Vec::new();
    };
    serde_json::from_str(&text).unwrap_or_else(|e| {
        log::error!("{} is unreadable ({e}), set aside as .bak", file.display());
        let _ = fs::rename(file, file.with_extension("json.bak"));
        Vec::new()
    })
}

pub fn save(file: &Path, projects: &[Project]) -> io::Result<()> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(projects)?)?;
    fs::rename(tmp, file)
}

pub fn same_folder(a: &Path, b: &Path) -> bool {
    let canonical = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    canonical(a) == canonical(b)
}

pub fn near(path: &Path) -> Option<PathBuf> {
    if path.is_dir() {
        return None;
    }
    let mut base = path.parent()?;
    let mut missing = path.file_name()?;
    while !base.is_dir() {
        missing = base.file_name()?;
        base = base.parent()?;
    }
    let wanted = missing.to_string_lossy().to_lowercase();
    let distance = |name: &str| {
        let (a, b): (Vec<char>, Vec<char>) = (
            wanted.chars().collect(),
            name.to_lowercase().chars().collect(),
        );
        let mut row: Vec<usize> = (0..=b.len()).collect();
        for (i, ca) in a.iter().enumerate() {
            let mut previous = row[0];
            row[0] = i + 1;
            for (j, cb) in b.iter().enumerate() {
                let current = row[j + 1];
                row[j + 1] = (previous + usize::from(ca != cb))
                    .min(row[j] + 1)
                    .min(current + 1);
                previous = current;
            }
        }
        row[b.len()]
    };
    let closest = fs::read_dir(base)
        .ok()?
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            (distance(&name), entry.path())
        })
        .min_by_key(|(d, _)| *d)
        .filter(|(d, _)| *d <= 2.max(wanted.chars().count() / 3))
        .map(|(_, p)| p);
    closest.or_else(|| (base.parent().is_some()).then(|| base.to_path_buf()))
}

pub fn inside(project: &Path, file: &Path) -> Option<PathBuf> {
    let root = fs::canonicalize(project).ok()?;
    let file = project.join(file);
    let resolved = match fs::canonicalize(&file) {
        Ok(path) => path,
        Err(_) if file.symlink_metadata().is_err() => fs::canonicalize(file.parent()?)
            .ok()?
            .join(file.file_name()?),
        Err(_) => return None,
    };
    resolved.starts_with(&root).then_some(resolved)
}

pub fn branch(dir: &Path) -> Option<String> {
    let dot_git = dir.join(".git");
    let git_dir = if dot_git.is_file() {
        let link = fs::read_to_string(&dot_git).ok()?;
        dir.join(link.strip_prefix("gitdir:")?.trim())
    } else {
        dot_git
    };
    let head = fs::read_to_string(git_dir.join("HEAD")).ok()?;
    let head = head.trim();
    Some(match head.strip_prefix("ref: refs/heads/") {
        Some(name) => name.to_string(),
        None => head.chars().take(7).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("squadron-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reorders_projects_and_keeps_unknown_ones_last() {
        let project = |name: &str| Project {
            name: name.into(),
            path: PathBuf::from(format!("/p/{name}")),
            ..Default::default()
        };
        let mut list = vec![project("a"), project("b"), project("c")];
        reorder(&mut list, &[PathBuf::from("/p/c"), PathBuf::from("/p/a")]);
        let names: Vec<_> = list.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["c", "a", "b"]);
    }

    #[test]
    fn reorders_groups_and_keeps_unknown_ones_last() {
        let mut groups = vec![group("a", ""), group("b", ""), group("c", "a")];
        order_groups(&mut groups, &["c".into(), "b".into()]);
        let ids: Vec<_> = groups.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["c", "b", "a"]);
    }

    #[test]
    fn suggests_the_closest_existing_folder() {
        let dir = temp("near");
        fs::create_dir_all(dir.join("agence/hermes")).unwrap();
        fs::create_dir_all(dir.join("agence/orbit")).unwrap();
        assert_eq!(
            near(&dir.join("agence/herms")),
            Some(dir.join("agence/hermes"))
        );
        assert_eq!(
            near(&dir.join("agence/Hermes2/src")),
            Some(dir.join("agence/hermes"))
        );
        assert_eq!(
            near(&dir.join("agence/something-else")),
            Some(dir.join("agence"))
        );
        assert_eq!(near(&dir.join("agence/orbit")), None);
    }

    #[test]
    fn reads_the_branch_of_a_repo_and_of_a_worktree() {
        let repo = temp("repo");
        fs::create_dir(repo.join(".git")).unwrap();
        fs::write(repo.join(".git/HEAD"), "ref: refs/heads/feat/T15\n").unwrap();
        assert_eq!(branch(&repo).as_deref(), Some("feat/T15"));

        let worktree = temp("worktree");
        fs::write(
            worktree.join(".git"),
            format!("gitdir: {}\n", repo.join(".git").display()),
        )
        .unwrap();
        assert_eq!(branch(&worktree).as_deref(), Some("feat/T15"));

        fs::write(repo.join(".git/HEAD"), "4eb5853abcdef\n").unwrap();
        assert_eq!(branch(&repo).as_deref(), Some("4eb5853"));

        assert_eq!(branch(&temp("plain")), None);
    }

    #[test]
    fn keeps_file_access_inside_the_project() {
        let root = temp("inside");
        fs::create_dir(root.join("src")).unwrap();
        fs::write(root.join("src/a.php"), "").unwrap();
        assert!(inside(&root, Path::new("src/a.php")).is_some());
        assert!(inside(&root, &root.join("src/new.php")).is_some());
        assert!(inside(&root, Path::new("../escape.txt")).is_none());
        assert!(inside(&root, Path::new("/etc/passwd")).is_none());
        std::os::unix::fs::symlink("/etc", root.join("src/etc")).unwrap();
        assert!(inside(&root, Path::new("src/etc/passwd")).is_none());
        std::os::unix::fs::symlink(root.join("missing/target"), root.join("src/dangling")).unwrap();
        assert!(inside(&root, Path::new("src/dangling")).is_none());
    }

    #[test]
    fn gives_each_project_the_least_used_color() {
        let project = |color: &str| Project {
            color: color.into(),
            ..Default::default()
        };
        let mut list = vec![project(""), project(COLORS[0]), project("")];
        assert!(paint(&mut list));
        let colors: Vec<_> = list.iter().map(|p| p.color.as_str()).collect();
        assert_eq!(colors, [COLORS[1], COLORS[0], COLORS[2]]);
        assert!(!paint(&mut list));
    }

    #[test]
    fn saves_reloads_and_sets_aside_a_broken_file() {
        let dir = temp("store");
        let file = dir.join("projects.json");
        assert!(load(&file).is_empty());

        let projects = vec![Project {
            name: "orbit".into(),
            path: "/home/user/orbit".into(),
            rules: vec!["Bash(git push:*)".into()],
            cards: vec![Card {
                id: "c1".into(),
                key: "T16".into(),
                title: "Segment export".into(),
                prompt: String::new(),
                goal: "the export tests pass".into(),
                files: Vec::new(),
                column: Column::Review,
                agent: Some("a1".into()),
                auto: Some(Column::Review),
                parent: Some("c0".into()),
            }],
            color: "#A78BFA".into(),
            icon: "rocket".into(),
            image: "data:image/png;base64,AA".into(),
            backdrop: "light".into(),
            pinned: true,
            tab_closed_at: 0,
            own_tab: true,
            group: "g1".into(),
            runs_off: true,
            runs_quiet: false,
            runs_hidden: vec!["Copilot".into()],
            items_hidden: vec!["jira.sprint".into()],
            repository: "github.com/Jgrasp/squadron".into(),
            review_prompt: "Check the Sylius upgrade notes.".into(),
            auto_review: true,
            skip_pulls: vec!["from release/*".into(), "into main".into()],
            defaults: Defaults {
                model: Some("sonnet".into()),
                effort: None,
                mode: Some("plan".into()),
                advisor: None,
                account: None,
            },
            trust: Some(crate::trust::Trust {
                trusted: true,
                seen: vec!["allow\u{1f}\u{1f}Bash(npm:*)".into()],
            }),
        }];
        save(&file, &projects).unwrap();
        assert!(
            fs::read_to_string(&file)
                .unwrap()
                .contains(r#""column": "review""#)
        );
        assert_eq!(load(&file), projects);

        fs::write(&file, "{not json").unwrap();
        assert!(load(&file).is_empty());
        assert!(dir.join("projects.json.bak").exists());
    }

    #[test]
    fn a_project_keeps_its_own_tab_while_pinned() {
        let mut project: Project =
            serde_json::from_str(r#"{"name":"a","path":"/a","tab_closed_at":42}"#).unwrap();
        let state = |p: &Project| (p.pinned, p.own_tab, p.tab_closed_at);
        assert_eq!(state(&project), (false, false, 42));

        project.set_tab(None, Some(true), None);
        assert_eq!(state(&project), (true, true, 0));
        project.set_tab(None, Some(false), None);
        assert_eq!(state(&project), (true, false, 0));

        project.set_tab(None, Some(true), None);
        project.set_tab(Some(false), None, None);
        assert_eq!(state(&project), (false, false, 0));

        project.set_tab(None, Some(true), None);
        project.set_tab(None, None, Some(7));
        assert_eq!(state(&project), (false, false, 7));
    }

    #[test]
    fn a_hidden_tab_becomes_a_tab_closed_now() {
        let read = |json: &str| serde_json::from_str::<Project>(json).unwrap().tab_closed_at;
        assert!(read(r#"{"name":"a","path":"/a","tab_hidden":true}"#) > 1_700_000_000_000);
        assert_eq!(read(r#"{"name":"a","path":"/a","tab_hidden":false}"#), 0);
        assert_eq!(read(r#"{"name":"a","path":"/a","tab_closed_at":42}"#), 42);
        assert_eq!(read(r#"{"name":"a","path":"/a"}"#), 0);
    }

    #[test]
    fn an_archived_project_comes_back() {
        let project: Project =
            serde_json::from_str(r#"{"name":"a","path":"/a","archived":true}"#).unwrap();
        assert!(
            !serde_json::to_string(&project)
                .unwrap()
                .contains("archived")
        );
    }

    fn group(id: &str, parent: &str) -> Group {
        Group {
            id: id.into(),
            name: id.into(),
            parent: parent.into(),
            ..Group::default()
        }
    }

    #[test]
    fn accepts_only_known_logo_backgrounds() {
        for ok in ["", "none", "light", "dark", "#fff", "#E8E1FF"] {
            assert_eq!(check_backdrop(ok.into()).as_deref(), Ok(ok));
        }
        for bad in ["red", "#12345", "#ggg", "url(x)", "#fff;color:red"] {
            assert!(check_backdrop(bad.into()).is_err());
        }
    }

    #[test]
    fn restyles_a_group_and_keeps_old_files_readable() {
        let mut groups: Vec<Group> =
            serde_json::from_str(r#"[{"id":"a","name":"A","parent":""}]"#).unwrap();
        assert!(!groups[0].tab && groups[0].color.is_empty());
        let look = Look {
            color: Some("#4ADE80".into()),
            icon: Some("cart".into()),
            tab: Some(true),
            pinned: Some(true),
            label: Some("top".into()),
            ..Look::default()
        };
        restyle_group(&mut groups, "a", look).unwrap();
        assert_eq!(groups[0].color, "#4ADE80");
        assert!(groups[0].tab && groups[0].pinned);
        let bad = Look {
            label: Some("middle".into()),
            ..Look::default()
        };
        assert!(restyle_group(&mut groups, "a", bad).is_err());
        let remote = Look {
            image: Some("https://x/y.png".into()),
            ..Look::default()
        };
        assert!(restyle_group(&mut groups, "a", remote).is_err());
        assert!(
            !serde_json::to_string(&group("b", ""))
                .unwrap()
                .contains("color")
        );
    }

    #[test]
    fn nests_groups_without_cycles_or_strangers() {
        let mut groups = Vec::new();
        add_group(&mut groups, "a".into(), " Clients ", String::new()).unwrap();
        add_group(&mut groups, "b".into(), "Ring", "a".into()).unwrap();
        assert_eq!(groups[0].name, "Clients");
        assert!(add_group(&mut groups, "a".into(), "Again", String::new()).is_err());
        assert!(add_group(&mut groups, "c".into(), "  ", String::new()).is_err());
        assert!(add_group(&mut groups, "c".into(), "Lost", "nope".into()).is_err());
        assert!(edit_group(&mut groups, "a", None, Some("b".into())).is_err());
        assert!(edit_group(&mut groups, "a", None, Some("a".into())).is_err());
        edit_group(&mut groups, "b", Some("Ring Inc"), Some(String::new())).unwrap();
        assert_eq!(groups[1].name, "Ring Inc");
        assert_eq!(groups[1].parent, "");
        assert!(edit_group(&mut groups, "b", Some(" "), None).is_err());
    }

    #[test]
    fn dissolving_a_group_lifts_its_content_one_level() {
        let mut groups = vec![group("a", ""), group("b", "a"), group("c", "b")];
        let project = |name: &str, group: &str| Project {
            name: name.into(),
            path: PathBuf::from(format!("/p/{name}")),
            group: group.into(),
            ..Default::default()
        };
        let mut list = vec![project("x", "b"), project("y", "a"), project("z", "")];
        dissolve(&mut groups, &mut list, "b").unwrap();
        let ids: Vec<_> = groups
            .iter()
            .map(|g| (g.id.as_str(), g.parent.as_str()))
            .collect();
        assert_eq!(ids, [("a", ""), ("c", "a")]);
        let places: Vec<_> = list.iter().map(|p| p.group.as_str()).collect();
        assert_eq!(places, ["a", "a", ""]);
        assert!(dissolve(&mut groups, &mut list, "b").is_err());
    }

    #[test]
    fn places_several_projects_in_an_existing_group_only() {
        let groups = vec![group("a", "")];
        let project = |name: &str| Project {
            path: PathBuf::from(format!("/p/{name}")),
            ..Default::default()
        };
        let mut list = vec![project("x"), project("y"), project("z")];
        place(
            &groups,
            &mut list,
            &[PathBuf::from("/p/x"), PathBuf::from("/p/z")],
            "a",
        )
        .unwrap();
        let places: Vec<_> = list.iter().map(|p| p.group.as_str()).collect();
        assert_eq!(places, ["a", "", "a"]);
        assert!(place(&groups, &mut list, &[PathBuf::from("/p/x")], "nope").is_err());
        place(&groups, &mut list, &[PathBuf::from("/p/x")], "").unwrap();
        assert_eq!(list[0].group, "");
    }

    #[test]
    fn saves_and_reloads_groups() {
        let dir = temp("groups");
        let file = dir.join("groups.json");
        assert!(load_groups(&file).is_empty());
        let groups = vec![group("a", ""), group("b", "a")];
        save_groups(&file, &groups).unwrap();
        assert_eq!(load_groups(&file), groups);
        fs::write(&file, "[oops").unwrap();
        assert!(load_groups(&file).is_empty());
        assert!(dir.join("groups.json.bak").exists());
    }
}
