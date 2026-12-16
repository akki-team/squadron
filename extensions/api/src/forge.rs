use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Input<A> {
    pub host: String,
    pub repo: String,
    pub groups: BTreeMap<String, String>,
    pub args: A,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NoArgs {}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct BranchArgs {
    pub branch: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NumberArgs {
    pub number: u64,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct MergeArgs {
    pub number: u64,
    pub method: Option<String>,
    pub delete_branch: Option<bool>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CreateArgs {
    pub branch: String,
    pub base: String,
    pub title: String,
    pub description: String,
    pub draft: bool,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ReplyArgs {
    pub number: u64,
    pub to: String,
    pub kind: String,
    pub body: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ResolveArgs {
    pub number: u64,
    pub to: String,
    pub kind: String,
    pub resolved: bool,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PostArgs {
    pub number: u64,
    pub head: String,
    pub drafts: Vec<Draft>,
    pub summary: String,
    pub verdict: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct UpdateArgs {
    pub number: u64,
    pub title: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PeopleArgs {
    pub number: u64,
    pub query: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ReviewersArgs {
    pub number: u64,
    pub add: Vec<String>,
    pub remove: Vec<String>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Pull {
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

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Reviewer {
    pub id: String,
    pub name: String,
    pub avatar: String,
    pub verdict: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Numbered {
    pub pull: Pull,
    pub additions: Option<u64>,
    pub deletions: Option<u64>,
    pub files: Option<u64>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Lists {
    pub review: Vec<Pull>,
    pub mine: Vec<Pull>,
    pub others: Vec<Pull>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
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

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Draft {
    pub path: String,
    pub line: u32,
    pub removed: bool,
    pub body: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Posted {
    pub done: usize,
    pub said: bool,
    pub error: Option<String>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Person {
    pub id: String,
    pub login: String,
    pub name: String,
    pub avatar: String,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Run {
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

pub fn input<A: DeserializeOwned + Default>(input: &str) -> Result<Input<A>, String> {
    serde_json::from_str(input).map_err(|e| format!("The forge input is not valid: {e}"))
}

pub fn answer<T: Serialize>(value: &T) -> Result<String, String> {
    serde_json::to_string(value).map_err(|e| e.to_string())
}

pub fn failure(code: Option<&str>, title: Value, detail: Option<Value>) -> String {
    let mut error = json!({ "title": title });
    if let Some(code) = code {
        error["code"] = json!(code);
    }
    if let Some(detail) = detail {
        error["detail"] = detail;
    }
    error.to_string()
}

pub fn unsupported(call: &str) -> String {
    failure(
        Some("unsupported"),
        json!({
            "en": format!("This extension does not answer {call}."),
            "fr": format!("Cette extension ne répond pas à {call}."),
        }),
        None,
    )
}

pub fn no_account(title: Value) -> String {
    failure(Some("account"), title, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_an_input_with_missing_and_unknown_fields() {
        let found: Input<NumberArgs> =
            input(r#"{"host":"github.com","repo":"acme/shop","args":{"number":7},"later":1}"#)
                .unwrap();
        assert_eq!((found.repo.as_str(), found.args.number), ("acme/shop", 7));
        assert!(found.groups.is_empty());
        let pull: Pull = serde_json::from_str(r#"{"number":3,"soon":true}"#).unwrap();
        assert_eq!((pull.number, pull.checks), (3, None));
    }

    #[test]
    fn reads_merge_args_from_old_and_new_cores() {
        let old: Input<MergeArgs> = input(r#"{"args":{"number":7}}"#).unwrap();
        assert_eq!(
            old.args,
            MergeArgs {
                number: 7,
                method: None,
                delete_branch: None
            }
        );
        let new = r#"{"args":{"number":7,"method":"squash","delete_branch":true}}"#;
        let found: Input<MergeArgs> = input(new).unwrap();
        assert_eq!(
            (found.args.method.as_deref(), found.args.delete_branch),
            (Some("squash"), Some(true))
        );
        let older: Input<NumberArgs> = input(new).unwrap();
        assert_eq!(older.args.number, 7);
        let pull: Pull = serde_json::from_str(r#"{"number":3}"#).unwrap();
        assert!(
            pull.merge_methods.is_empty()
                && pull.delete_branch.is_none()
                && !pull.delete_branch_settable
                && !pull.auto_merge
        );
    }

    #[test]
    fn reads_create_args() {
        let found: Input<CreateArgs> = input(
            r#"{"args":{"branch":"feat/x","base":"main","title":"Export to Xero","description":"Sends the ledger","draft":true}}"#,
        )
        .unwrap();
        assert_eq!(
            (
                found.args.branch.as_str(),
                found.args.base.as_str(),
                found.args.draft
            ),
            ("feat/x", "main", true)
        );
        let bare: Input<CreateArgs> = input(r#"{"args":{"branch":"feat/x"}}"#).unwrap();
        assert!(bare.args.title.is_empty() && !bare.args.draft);
    }

    #[test]
    fn reads_reviewers_and_people_with_or_without_ids() {
        let old: Reviewer =
            serde_json::from_str(r#"{"name":"Ada","avatar":"a.png","verdict":"waiting"}"#).unwrap();
        assert_eq!((old.id.as_str(), old.verdict.as_str()), ("", "waiting"));
        let old: Person = serde_json::from_str(r#"{"name":"Ada","avatar":"a.png"}"#).unwrap();
        assert!(old.id.is_empty() && old.login.is_empty() && old.name == "Ada");
        let new: Person =
            serde_json::from_str(r#"{"id":"42","login":"ada","name":"Ada","avatar":""}"#).unwrap();
        assert_eq!((new.id.as_str(), new.login.as_str()), ("42", "ada"));
        let people: Input<PeopleArgs> = input(r#"{"args":{"number":7}}"#).unwrap();
        assert_eq!((people.args.number, people.args.query.as_str()), (7, ""));
        let asked: Input<ReviewersArgs> =
            input(r#"{"args":{"number":7,"add":["ada"],"remove":["bob"]}}"#).unwrap();
        assert_eq!(
            (asked.args.add, asked.args.remove),
            (vec!["ada".to_string()], vec!["bob".to_string()])
        );
        let bare: Input<ReviewersArgs> = input(r#"{"args":{"number":7}}"#).unwrap();
        assert!(bare.args.add.is_empty() && bare.args.remove.is_empty());
    }

    #[test]
    fn writes_errors_the_core_reads() {
        let error: Value = serde_json::from_str(&unsupported("runs")).unwrap();
        assert_eq!(error["code"], "unsupported");
        assert_eq!(error["title"]["en"], "This extension does not answer runs.");
        let error: Value =
            serde_json::from_str(&no_account(json!("Add a GitHub account"))).unwrap();
        assert_eq!(
            (error["code"].as_str(), error.get("detail")),
            (Some("account"), None)
        );
    }
}
