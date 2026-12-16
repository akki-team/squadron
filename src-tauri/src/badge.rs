use tauri::AppHandle;
#[cfg(target_os = "macos")]
use tauri::Manager;

#[tauri::command]
pub fn set_badge_count(app: AppHandle, count: u32) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        linux(&app, count)
    }
    #[cfg(target_os = "macos")]
    {
        app.get_webview_window("main")
            .ok_or("No main window.")?
            .set_badge_count((count > 0).then_some(i64::from(count)))
            .map_err(|e| e.to_string())
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    {
        let _ = (app, count);
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn desktop_id(dev: bool) -> String {
    std::env::var("GIO_LAUNCHED_DESKTOP_FILE")
        .ok()
        .and_then(|path| {
            std::path::Path::new(&path)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| {
            (if dev {
                "squadron-dev.desktop"
            } else {
                "squadron.desktop"
            })
            .into()
        })
}

#[cfg(target_os = "linux")]
fn linux(app: &AppHandle, count: u32) -> Result<(), String> {
    use gtk::glib::{ToVariant, Variant, VariantDict};
    let dev = app.config().identifier.starts_with(crate::DEV_ID);
    let props = VariantDict::new(None);
    props.insert("count", i64::from(count));
    props.insert("count-visible", count > 0);
    let body = Variant::tuple_from_iter([
        format!("application://{}", desktop_id(dev)).to_variant(),
        props.end(),
    ]);
    gtk::gio::bus_get_sync(gtk::gio::BusType::Session, None::<&gtk::gio::Cancellable>)
        .and_then(|bus| {
            bus.emit_signal(
                None,
                "/com/canonical/unity/launcherentry/squadron",
                "com.canonical.Unity.LauncherEntry",
                "Update",
                Some(&body),
            )
        })
        .map_err(|e| e.to_string())
}
