// The desktop shell: one window running the web app from apps/web/dist, plus the plugins it calls from JavaScript.
// Google sign-in returns through the app's link scheme; on Windows and Linux that link starts a second copy of the
// app, so single-instance hands the link to the running window and closes the copy.
// window.print() does nothing in the desktop webviews (macOS, Linux), so the page asks the shell to print.
#[tauri::command]
fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(desktop)]
    return window.print().map_err(|e| e.to_string());
    #[cfg(mobile)]
    {
        let _ = window;
        Err("Printing is not available on phones".into())
    }
}

/// The key that encrypts the saved sign-in on this computer. It lives in the system keychain, not in the app's
/// files, so copying the app's folder doesn't copy a usable sign-in. `fresh` is stored the first time.
/// Phones keep each app's files private already, so they keep the sign-in as before.
#[tauri::command]
fn session_key(app: tauri::AppHandle, fresh: String) -> Result<String, String> {
    #[cfg(desktop)]
    {
        use tauri::Manager;
        let entry = keyring::Entry::new(&app.config().identifier, "session-key").map_err(|e| e.to_string())?;
        match entry.get_password() {
            Ok(key) => Ok(key),
            Err(keyring::Error::NoEntry) => entry.set_password(&fresh).map(|_| fresh).map_err(|e| e.to_string()),
            Err(e) => Err(e.to_string()),
        }
    }
    #[cfg(mobile)]
    {
        let _ = (app, fresh);
        Err("No system keychain on phones".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    #[cfg(any(windows, target_os = "linux"))]
    {
        use tauri::Manager;
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|_app| {
            // Linux and Windows development builds register the link scheme at run time; installers do it on install.
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = _app.deep_link().register_all();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![print_page, session_key])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
