use serde::Serialize;

#[derive(Serialize)]
pub struct DiagnosticInfo {
    pub app_version: String,
    pub os: String,
    pub arch: String,
    /// Version of the system webview actually rendering the UI: WebView2 on
    /// Windows, WKWebView on macOS, WebKitGTK on Linux. The one piece of the
    /// environment that varies per machine and that SeeNote doesn't ship, so
    /// it's the first thing worth knowing when a UI bug reproduces on one
    /// user's Windows box and nowhere else. `Err` when the runtime is missing
    /// or unreadable, which is itself the answer in that case.
    pub webview: String,
    /// Only ever "debug" under `tauri dev` — an installed build is always
    /// "release", so the frontend hides it unless it says otherwise.
    pub build: String,
}

#[tauri::command]
pub fn get_diagnostic_info(app: tauri::AppHandle) -> DiagnosticInfo {
    DiagnosticInfo {
        app_version: app.package_info().version.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        webview: tauri::webview_version().unwrap_or_else(|e| format!("unavailable ({e})")),
        build: if cfg!(debug_assertions) { "debug".into() } else { "release".into() },
    }
}

/// Total physical RAM in bytes, or None where we can't tell. The webview can't
/// say on macOS or Linux (WebKit has no `navigator.deviceMemory`), and the video
/// frame cache is sized from it. Windows returns None: WebView2 reports
/// deviceMemory itself.
#[tauri::command]
pub async fn system_memory_bytes() -> Option<u64> {
    total_memory_bytes()
}

#[cfg(target_os = "macos")]
fn total_memory_bytes() -> Option<u64> {
    let mut value: u64 = 0;
    let mut len = std::mem::size_of::<u64>();
    // SAFETY: "hw.memsize" is a u64; `value` and `len` describe a buffer of
    // exactly that size, and no new value is being set.
    let rc = unsafe {
        libc::sysctlbyname(
            c"hw.memsize".as_ptr(),
            &mut value as *mut u64 as *mut libc::c_void,
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    };
    (rc == 0 && value > 0).then_some(value)
}

#[cfg(target_os = "linux")]
fn total_memory_bytes() -> Option<u64> {
    parse_meminfo_total(&std::fs::read_to_string("/proc/meminfo").ok()?)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn total_memory_bytes() -> Option<u64> {
    None
}

/// Bytes from the `MemTotal:` line of /proc/meminfo (given there in kB).
#[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
fn parse_meminfo_total(meminfo: &str) -> Option<u64> {
    let line = meminfo.lines().find(|l| l.starts_with("MemTotal:"))?;
    let kb: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
    Some(kb * 1024)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meminfo_total_in_bytes() {
        let s = "MemTotal:       16303428 kB\nMemFree:         1234 kB\n";
        assert_eq!(parse_meminfo_total(s), Some(16303428 * 1024));
        assert_eq!(parse_meminfo_total("MemFree: 1 kB\n"), None);
    }

    #[test]
    fn total_memory_is_plausible_where_supported() {
        if let Some(b) = total_memory_bytes() {
            assert!(b > 512 * 1024 * 1024);
        }
    }
}
