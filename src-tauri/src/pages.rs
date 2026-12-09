use axum::body::Body;
use axum::extract::State;
use axum::response::Response;
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, OnceLock};

pub static PORT: OnceLock<u16> = OnceLock::new();
static ARTIFACTS: LazyLock<String> = LazyLock::new(token);
static EXTENSIONS: LazyLock<String> = LazyLock::new(token);

type Extensions = Arc<dyn Fn(&str) -> http::Response<Vec<u8>> + Send + Sync>;

#[derive(Clone)]
struct Pages {
    artifacts: PathBuf,
    extensions: Extensions,
}

#[derive(Debug, PartialEq)]
enum Page<'a> {
    Theme(&'a str),
    Kit(&'a str),
    Artifact(&'a str),
    Extension(&'a str),
}

fn token() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

fn origin() -> String {
    format!(
        "http://127.0.0.1:{}",
        PORT.get().copied().unwrap_or_default()
    )
}

pub fn bases() -> Option<[String; 2]> {
    PORT.get()?;
    Some([
        format!("{}/{}", origin(), *ARTIFACTS),
        format!("{}/{}", origin(), *EXTENSIONS),
    ])
}

fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

fn route(path: &str) -> Option<Page<'_>> {
    if path.starts_with("/__squadron/") {
        return Some(Page::Theme(path));
    }
    if path.starts_with("/_squadron/") {
        return Some(Page::Kit(path));
    }
    let (token, _) = path.strip_prefix('/')?.split_once('/')?;
    let rest = &path[token.len() + 1..];
    if same(token, &ARTIFACTS) {
        Some(Page::Artifact(rest))
    } else if same(token, &EXTENSIONS) {
        Some(Page::Extension(rest))
    } else {
        None
    }
}

fn csp(page: &Page) -> Option<String> {
    let origin = origin();
    match page {
        Page::Artifact(_) => Some(format!(
            "default-src {origin}/__squadron/ {origin}/{a}/ https: data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src {origin}/{a}/ data: blob:; form-action 'none'",
            a = *ARTIFACTS
        )),
        Page::Extension(_) => Some(format!(
            "default-src {origin}/_squadron/ {origin}/{e}/ data: blob: 'unsafe-inline'; connect-src 'none'; form-action 'none'",
            e = *EXTENSIONS
        )),
        _ => None,
    }
}

fn missing() -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(404)
        .header("Content-Type", "text/plain")
        .body(b"Not found".to_vec())
        .unwrap()
}

fn answer(pages: &Pages, path: &str) -> http::Response<Vec<u8>> {
    let Some(page) = route(path) else {
        return missing();
    };
    let mut response = match page {
        Page::Theme(path) => crate::artifacts::asset(path).unwrap_or_else(missing),
        Page::Kit(path) => crate::extensions::kit(path).unwrap_or_else(missing),
        Page::Artifact(path) => crate::artifacts::serve(&pages.artifacts, path),
        Page::Extension(path) => (pages.extensions)(path),
    };
    if let Some(policy) = csp(&page) {
        response.headers_mut().insert(
            "Content-Security-Policy",
            http::HeaderValue::from_str(&policy).unwrap(),
        );
    }
    response
}

async fn serve(State(pages): State<Pages>, uri: http::Uri) -> Response {
    let path = uri.path().to_string();
    tokio::task::spawn_blocking(move || answer(&pages, &path))
        .await
        .unwrap_or_else(|_| missing())
        .map(Body::from)
}

pub fn router(
    artifacts: PathBuf,
    extensions: impl Fn(&str) -> http::Response<Vec<u8>> + Send + Sync + 'static,
) -> axum::Router {
    axum::Router::new().fallback(serve).with_state(Pages {
        artifacts,
        extensions: Arc::new(extensions),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    fn get(port: u16, path: &str) -> (String, String, String) {
        let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(
            stream,
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n"
        )
        .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        let (head, body) = response.split_once("\r\n\r\n").unwrap_or_default();
        let status = head.split(' ').nth(1).unwrap_or_default().to_string();
        let csp = head
            .lines()
            .find_map(|l| {
                l.to_ascii_lowercase()
                    .strip_prefix("content-security-policy: ")
                    .map(|_| l[25..].to_string())
            })
            .unwrap_or_default();
        (status, csp, body.to_string())
    }

    #[test]
    fn routes_only_the_tokens_of_this_run() {
        let (a, e) = (ARTIFACTS.as_str(), EXTENSIONS.as_str());
        assert_ne!(a, e);
        assert_eq!(a.len(), 32);
        assert_eq!(
            route(&format!("/{a}/agent/page/index.html")),
            Some(Page::Artifact("/agent/page/index.html"))
        );
        assert_eq!(
            route(&format!("/{e}/ext/panel.html")),
            Some(Page::Extension("/ext/panel.html"))
        );
        assert_eq!(
            route("/__squadron/theme.css"),
            Some(Page::Theme("/__squadron/theme.css"))
        );
        assert_eq!(
            route("/_squadron/kit.js"),
            Some(Page::Kit("/_squadron/kit.js"))
        );
        for refused in [
            "/agent/page/index.html".to_string(),
            format!("/{}/agent/page/index.html", &a[..31]),
            format!("/{a}x/agent/page/index.html"),
            format!("/{}/agent/page/index.html", a.to_uppercase()),
            format!("/{a}"),
            "/mcp".into(),
            "/".into(),
            String::new(),
        ] {
            assert_eq!(route(&refused), None, "{refused}");
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn serves_each_kind_behind_its_token_with_its_own_policy() {
        let root = std::env::temp_dir().join(format!("squadron-pages-{}", uuid::Uuid::new_v4()));
        crate::artifacts::write(&root, "a1", "page", "html", "<p>Hi</p>").unwrap();
        std::fs::write(root.join("secret.txt"), "no").unwrap();
        let router = router(root.clone(), |path| {
            http::Response::builder()
                .body(format!("extension {path}").into_bytes())
                .unwrap()
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        PORT.set(port).unwrap();
        tokio::spawn(async move { axum::serve(listener, router).await });
        let [artifacts, extensions] = bases().unwrap();
        let (a, e) = (
            artifacts.rsplit('/').next().unwrap().to_string(),
            extensions.rsplit('/').next().unwrap().to_string(),
        );
        assert_eq!(artifacts, format!("http://127.0.0.1:{port}/{a}"));
        let answers = tokio::task::spawn_blocking(move || {
            let page = get(port, &format!("/{a}/a1/page/index.html"));
            assert_eq!(page.0, "200");
            assert!(page.2.starts_with("<p>Hi</p>"));
            assert!(page.1.contains(&format!("default-src http://127.0.0.1:{port}/__squadron/ http://127.0.0.1:{port}/{a}/ https:")));
            assert!(!page.1.contains("'self'") && !page.1.contains(&e));
            let panel = get(port, &format!("/{e}/ext/panel.html"));
            assert_eq!((panel.0.as_str(), panel.2.as_str()), ("200", "extension /ext/panel.html"));
            assert!(panel.1.contains(&format!("default-src http://127.0.0.1:{port}/_squadron/ http://127.0.0.1:{port}/{e}/ data:")));
            assert!(panel.1.contains("connect-src 'none'") && !panel.1.contains(&a));
            assert_eq!(get(port, &format!("/{e}/a1/page/index.html")).2, "extension /a1/page/index.html");
            assert_eq!(get(port, "/__squadron/theme.css").0, "200");
            assert_eq!(get(port, "/_squadron/kit.js").0, "200");
            [
                get(port, "/a1/page/index.html").0,
                get(port, &format!("/{a}x/a1/page/index.html")).0,
                get(port, &format!("/{a}/a1/page/../../secret.txt")).0,
                get(port, &format!("/{a}/a1/page/%2e%2e/%2e%2e/secret.txt")).0,
                get(port, &format!("/{a}/__squadron/theme.css")).0,
                get(port, "/__squadron/../secret.txt").0,
                get(port, "/_squadron/kit.css/x").0,
            ]
        })
        .await
        .unwrap();
        assert!(answers.iter().all(|s| s == "404"), "{answers:?}");
        std::fs::remove_dir_all(root).unwrap();
    }
}
