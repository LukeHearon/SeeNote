//! Running buzzdetect on the open track.
//!
//! SeeNote does not ship a model or an inference runtime. The user points it at
//! an installed buzzdetect app (or a clone of the buzzdetect repository), and
//! SeeNote runs that install's engine as a child process, the same way the
//! buzzdetect app does: `buzzdetect-engine --only <file>` over the project's
//! media root, writing into the project's buzzdetect directory. The engine
//! reports progress as `BDPROGRESS {json}` lines on stdout, which are passed to
//! the frontend unparsed, and it takes `STOP` on stdin as a request to wind
//! down. buzzdetect owns the analysis and its output folder's manifest lock;
//! SeeNote only starts, watches and stops it.

use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::Manager;


/// The buzzdetect app's identifier (its tauri.conf.json), which names its
/// per-user data folder. Imported models live in `models/` there.
const BUZZDETECT_APP_ID: &str = "com.luke.buzzdetect";
/// What the engine prefixes its structured progress lines with
/// (engine/src/pipeline/progress_json.py).
const PROGRESS_MARKER: &str = "BDPROGRESS ";
/// What marks a directory as a model (engine/src/inference/models.py).
const MODEL_MARKER: &str = "config_model.json";
/// How long a stop request gets before the engine is killed outright.
const STOP_GRACE: Duration = Duration::from_secs(10);

#[cfg(windows)]
const ENGINE_BIN: &str = "buzzdetect-engine.exe";
#[cfg(not(windows))]
const ENGINE_BIN: &str = "buzzdetect-engine";

/// How to start one install's engine.
#[derive(Debug, PartialEq)]
struct Engine {
    program: PathBuf,
    /// The CLI script, for a repository clone run through its venv's Python.
    /// Empty for the app's frozen engine, which is the CLI.
    script: Option<PathBuf>,
    /// The engine's working directory. It must hold `models/` and
    /// `src/stream/drivers/`, which the engine addresses by relative path.
    workdir: PathBuf,
}

/// Find the engine in what the user pointed at, trying in turn:
///
/// - a macOS app bundle (`buzzdetect.app/Contents/Resources/engine-payload`)
/// - an install folder holding `engine-payload/` (Windows, Linux), or the
///   app's executable inside one
/// - a repository clone (`<repo>/engine`) or its engine folder, with the
///   `.venv` its README sets up
fn resolve_engine(path: &Path) -> Option<Engine> {
    let base = if path.is_file() { path.parent()? } else { path };
    let payloads = [
        base.join("Contents").join("Resources").join("engine-payload"),
        base.join("engine-payload"),
        base.join("resources").join("engine-payload"),
    ];
    for payload in payloads {
        let program = payload.join("engine-bin").join(ENGINE_BIN);
        if program.is_file() {
            return Some(Engine { program, script: None, workdir: payload });
        }
    }
    for engine_dir in [base.join("engine"), base.to_path_buf()] {
        let script = engine_dir.join("buzzdetect_cli.py");
        let python = if cfg!(windows) {
            engine_dir.join(".venv").join("Scripts").join("python.exe")
        } else {
            engine_dir.join(".venv").join("bin").join("python3")
        };
        if script.is_file() && python.is_file() {
            return Some(Engine { program: python, script: Some(script), workdir: engine_dir });
        }
    }
    None
}

fn no_engine(path: &str) -> String {
    format!(
        "No buzzdetect engine found at '{path}'. Choose the buzzdetect app, or a clone of the \
         buzzdetect repository whose engine/.venv is set up."
    )
}

/// buzzdetect's per-user model store, where its app puts imported models.
fn user_models_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    let dir = app.path().local_data_dir().ok()?.join(BUZZDETECT_APP_ID).join("models");
    dir.is_dir().then_some(dir)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelEntry {
    pub name: String,
    pub classes: Vec<String>,
    pub framelength_s: Option<f64>,
    pub description: Option<String>,
    /// Has the reduced-precision graph (`model.fp16.onnx`) a GPU can run.
    pub has_fp16: bool,
}

/// The models in `roots`, first root winning a name collision, as the engine
/// resolves them (bundled ahead of imported). Sorted by name. A folder without
/// a readable config, or without a class list, is not a model and is skipped.
fn list_models(roots: &[PathBuf]) -> Vec<ModelEntry> {
    let mut found: Vec<ModelEntry> = Vec::new();
    for root in roots {
        let Ok(entries) = std::fs::read_dir(root) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || found.iter().any(|m| m.name == name) {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(entry.path().join(MODEL_MARKER)) else { continue };
            let Ok(config) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
            let Some(classes) = config.get("classes").and_then(|c| c.as_array()) else { continue };
            found.push(ModelEntry {
                name,
                classes: classes.iter().filter_map(|c| c.as_str().map(String::from)).collect(),
                framelength_s: config.get("framelength_s").and_then(|v| v.as_f64()),
                description: config.get("description").and_then(|v| v.as_str()).map(String::from),
                has_fp16: entry.path().join("model.fp16.onnx").is_file(),
            });
        }
    }
    found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    found
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    /// The program that will be run, for the settings to show.
    pub engine: String,
    pub models: Vec<ModelEntry>,
    /// The GPU execution providers the install was built with
    /// (`engine-payload/gpu-providers.json`); None when it doesn't say, as for
    /// a repository clone.
    pub gpu_providers: Option<Vec<String>>,
}

/// What an app install's build recorded about GPU support.
fn gpu_providers(workdir: &Path) -> Option<Vec<String>> {
    let text = std::fs::read_to_string(workdir.join("gpu-providers.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    Some(
        value.get("gpu_providers")?.as_array()?
            .iter()
            .filter_map(|p| p.as_str().map(String::from))
            .collect(),
    )
}

/// Check that `app_path` holds a buzzdetect engine, and list the models it can
/// run: the install's bundled models, then those imported into the buzzdetect
/// app.
#[tauri::command]
pub async fn buzzdetect_engine_info(app: tauri::AppHandle, app_path: String) -> Result<EngineInfo, String> {
    super::shared::blocking(move || {
        let engine = resolve_engine(Path::new(&app_path)).ok_or_else(|| no_engine(&app_path))?;
        let mut roots = vec![engine.workdir.join("models")];
        roots.extend(user_models_dir(&app));
        Ok(EngineInfo {
            engine: engine.program.to_string_lossy().to_string(),
            models: list_models(&roots),
            gpu_providers: gpu_providers(&engine.workdir),
        })
    })
    .await
}

/// Where buzzdetect's installer puts the app on this platform, if it is there:
/// a starting value for the settings, so a typical install needs no browsing.
#[tauri::command]
pub fn buzzdetect_default_app_path(app: tauri::AppHandle) -> Option<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from("/Applications/buzzdetect.app"));
        if let Ok(home) = app.path().home_dir() {
            candidates.push(home.join("Applications").join("buzzdetect.app"));
        }
    } else if cfg!(windows) {
        // The NSIS installer's per-user default.
        if let Ok(local) = app.path().local_data_dir() {
            candidates.push(local.join("buzzdetect"));
        }
    } else {
        candidates.push(PathBuf::from("/usr/lib/buzzdetect"));
    }
    candidates
        .into_iter()
        .find(|p| resolve_engine(p).is_some())
        .map(|p| p.to_string_lossy().to_string())
}

/// A temporary results folder for analyzing `path` without saving beside it
/// (single-file mode): one per file, in the app's cache, created if needed.
/// Kept between runs, so a stopped analysis resumes; the OS may clear it.
#[tauri::command]
pub fn buzzdetect_temp_dir(app: tauri::AppHandle, path: String) -> Result<String, String> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut h);
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("buzzdetect")
        .join(format!("{:016x}", h.finish()));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().to_string())
}

/// One analysis: a single file, by its path under the media root.
#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    pub app_path: String,
    pub modelname: String,
    pub classes_out: Vec<String>,
    pub gain: f64,
    pub full_quality_decode: bool,
    /// The project's media root; the file's ident is its path below this.
    pub dir_audio: String,
    /// The project's buzzdetect directory.
    pub dir_out: String,
    /// The file, relative to `dir_audio`.
    pub file: String,
    /// One GPU worker instead of one CPU worker.
    #[serde(default)]
    pub use_gpu: bool,
    /// Let the GPU worker run the model's reduced-precision graph.
    #[serde(default)]
    pub fp16: bool,
    /// Run at a lower CPU priority.
    #[serde(default)]
    pub low_priority: bool,
    /// Check and write the output folder's manifest. Off for a single file
    /// analyzed beside its audio, which shouldn't lock that folder.
    #[serde(default = "default_true")]
    pub write_manifest: bool,
}

fn default_true() -> bool {
    true
}

/// The command line for a run. `--classes_out` takes any number of values, so
/// it goes last.
fn run_args(req: &RunRequest) -> Vec<String> {
    let mut args = vec![
        "--modelname".to_string(),
        req.modelname.clone(),
        "--dir_audio".to_string(),
        req.dir_audio.clone(),
        "--dir_out".to_string(),
        req.dir_out.clone(),
        "--only".to_string(),
        req.file.clone(),
        "--gain".to_string(),
        req.gain.to_string(),
        "--full_quality_decode".to_string(),
        req.full_quality_decode.to_string(),
        // One worker, on the GPU or the CPU: buzzdetect refuses a reduced-
        // precision run with any CPU worker, whose results would be fp32.
        "--analyzers_gpu".to_string(),
        (if req.use_gpu { "1" } else { "0" }).to_string(),
        "--analyzers_cpu".to_string(),
        (if req.use_gpu { "0" } else { "1" }).to_string(),
        "--low_priority".to_string(),
        req.low_priority.to_string(),
        "--verbosity_print".to_string(),
        "INFO".to_string(),
    ];
    // Only when off: an engine from before the option still runs the rest.
    if !req.write_manifest {
        args.extend(["--write_manifest".to_string(), "false".to_string()]);
    }
    args.push("--classes_out".to_string());
    args.extend(req.classes_out.iter().cloned());
    args
}

/// What a run reports, in order: progress and log lines while it runs, then
/// one `exit`.
#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RunEvent {
    /// A `BDPROGRESS` line's JSON, as the engine wrote it.
    Progress { event: serde_json::Value },
    /// Any other line of output.
    Log { line: String },
    Exit { code: Option<i32>, stopped: bool },
}

struct Running {
    id: u64,
    stdin: Option<ChildStdin>,
    pid: u32,
    stop_requested: bool,
}

fn running() -> &'static Mutex<Option<Running>> {
    static R: OnceLock<Mutex<Option<Running>>> = OnceLock::new();
    R.get_or_init(Default::default)
}

fn next_id() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static ID: AtomicU64 = AtomicU64::new(0);
    ID.fetch_add(1, Ordering::Relaxed) + 1
}

/// A line of the engine's output as an event.
fn classify_line(line: &str) -> RunEvent {
    if let Some(json) = line.strip_prefix(PROGRESS_MARKER) {
        if let Ok(event) = serde_json::from_str(json) {
            return RunEvent::Progress { event };
        }
    }
    RunEvent::Log { line: line.to_string() }
}

/// Start analyzing one file. Only one run at a time: starting a second while
/// one is going is refused. Returns at once with the run's id; what it does
/// arrives on `on_event`, ending with `exit`.
#[tauri::command]
pub async fn start_buzzdetect_run(req: RunRequest, on_event: Channel<RunEvent>) -> Result<u64, String> {
    let engine = resolve_engine(Path::new(&req.app_path)).ok_or_else(|| no_engine(&req.app_path))?;
    if !Path::new(&req.dir_out).is_absolute() || !Path::new(&req.dir_audio).is_absolute() {
        return Err("buzzdetect needs absolute media and results directories".into());
    }
    let mut slot = running().lock().map_err(|e| e.to_string())?;
    if slot.is_some() {
        return Err("A buzzdetect analysis is already running".into());
    }

    let mut cmd = Command::new(&engine.program);
    if let Some(script) = &engine.script {
        cmd.arg(script);
    }
    cmd.args(run_args(&req))
        .current_dir(&engine.workdir)
        .env("PYTHONUNBUFFERED", "1")
        // Reduced precision is an environment switch, not an argument
        // (buzzdetect/engine/src/inference/onnx.py).
        .env("BUZZDETECT_GPU_FP16", if req.use_gpu && req.fp16 { "1" } else { "0" })
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(models) = user_models_dir_for_child() {
        cmd.env("BUZZDETECT_MODELS_PATH", models);
    }
    // buzzdetect's CUDA build ships the NVIDIA runtime as loose libraries in
    // `engine-payload/nvidia`, which onnxruntime loads by bare name, so that
    // folder has to be on the child's library search path from the start, as
    // the buzzdetect app does it (its start_analysis).
    let nvidia = engine.workdir.join("nvidia");
    if nvidia.is_dir() {
        let var = if cfg!(windows) { "PATH" } else { "LD_LIBRARY_PATH" };
        let mut search = vec![nvidia];
        search.extend(std::env::split_paths(&std::env::var_os(var).unwrap_or_default()));
        if let Ok(joined) = std::env::join_paths(search) {
            cmd.env(var, joined);
        }
    }
    // Its own process group, so a stop that has to escalate reaches the whole
    // engine and not just a launcher.
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child: Child = cmd.spawn().map_err(|e| format!("could not start buzzdetect: {e}"))?;
    let id = next_id();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    *slot = Some(Running { id, stdin: child.stdin.take(), pid: child.id(), stop_requested: false });
    drop(slot);

    let readers: Vec<_> = [stdout.map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
                           stderr.map(|s| Box::new(s) as Box<dyn std::io::Read + Send>)]
        .into_iter()
        .flatten()
        .map(|pipe| {
            let tx = on_event.clone();
            std::thread::spawn(move || {
                for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                    if tx.send(classify_line(&line)).is_err() {
                        break;
                    }
                }
            })
        })
        .collect();

    std::thread::spawn(move || {
        let code = child.wait().ok().and_then(|s| s.code());
        // Every line is out before the exit is reported.
        for r in readers {
            let _ = r.join();
        }
        let stopped = {
            let mut slot = running().lock().unwrap();
            let stopped = slot.as_ref().is_some_and(|r| r.id == id && r.stop_requested);
            if slot.as_ref().is_some_and(|r| r.id == id) {
                *slot = None;
            }
            stopped
        };
        let _ = on_event.send(RunEvent::Exit { code, stopped });
    });

    Ok(id)
}

/// The model store to hand the child. Set once at startup from the app handle
/// (see `remember_user_models_dir`), since a spawn has no handle of its own.
fn user_models_dir_for_child() -> Option<PathBuf> {
    USER_MODELS.get().cloned().flatten()
}
static USER_MODELS: OnceLock<Option<PathBuf>> = OnceLock::new();

/// Called once from setup.
pub fn remember_user_models_dir(app: &tauri::AppHandle) {
    let _ = USER_MODELS.set(user_models_dir(app));
}

/// Ask the running analysis to stop. The engine finishes the chunk it is on,
/// keeps the partial result so a later run resumes from it, and exits; one
/// that hasn't within a few seconds is killed. Nothing to do if no run is going
/// or `id` names one already over.
#[tauri::command]
pub fn stop_buzzdetect_run(id: Option<u64>) -> Result<(), String> {
    let mut slot = running().lock().map_err(|e| e.to_string())?;
    let Some(run) = slot.as_mut() else { return Ok(()) };
    if id.is_some_and(|id| id != run.id) || run.stop_requested {
        return Ok(());
    }
    run.stop_requested = true;
    if let Some(stdin) = run.stdin.as_mut() {
        let _ = stdin.write_all(b"STOP\n").and_then(|_| stdin.flush());
    }
    let (run_id, pid) = (run.id, run.pid);
    std::thread::spawn(move || {
        std::thread::sleep(STOP_GRACE);
        let still = running().lock().unwrap().as_ref().is_some_and(|r| r.id == run_id);
        if still {
            kill_tree(pid);
        }
    });
    Ok(())
}

fn kill_tree(pid: u32) {
    #[cfg(unix)]
    {
        // The engine leads its own process group (see start_buzzdetect_run).
        let _ = Command::new("kill").args(["-KILL", &format!("-{pid}")]).status();
    }
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).status();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("seenote_bd_engine_{}_{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn touch(path: &Path) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, "").unwrap();
    }

    #[test]
    fn finds_the_engine_in_a_mac_app_bundle() {
        let app = tmp("bundle").join("buzzdetect.app");
        let payload = app.join("Contents/Resources/engine-payload");
        touch(&payload.join("engine-bin").join(ENGINE_BIN));
        let e = resolve_engine(&app).unwrap();
        assert_eq!(e.workdir, payload);
        assert_eq!(e.script, None);
    }

    #[test]
    fn finds_the_engine_beside_an_installed_executable() {
        let dir = tmp("install");
        touch(&dir.join("engine-payload/engine-bin").join(ENGINE_BIN));
        touch(&dir.join("buzzdetect.exe"));
        assert_eq!(resolve_engine(&dir.join("buzzdetect.exe")).unwrap().workdir, dir.join("engine-payload"));
        assert_eq!(resolve_engine(&dir).unwrap().workdir, dir.join("engine-payload"));
    }

    #[test]
    fn finds_a_repository_clone_only_with_its_venv() {
        let repo = tmp("repo");
        touch(&repo.join("engine/buzzdetect_cli.py"));
        assert_eq!(resolve_engine(&repo), None);
        let python = if cfg!(windows) { "engine/.venv/Scripts/python.exe" } else { "engine/.venv/bin/python3" };
        touch(&repo.join(python));
        let e = resolve_engine(&repo).unwrap();
        assert_eq!(e.workdir, repo.join("engine"));
        assert_eq!(e.script, Some(repo.join("engine/buzzdetect_cli.py")));
        assert_eq!(resolve_engine(&repo.join("engine")).unwrap(), e);
    }

    #[test]
    fn lists_models_with_the_first_root_winning_a_name() {
        let a = tmp("models_a");
        let b = tmp("models_b");
        fs::create_dir_all(a.join("m1")).unwrap();
        fs::write(a.join("m1").join(MODEL_MARKER), r#"{"classes": ["ins_buzz", "human"], "framelength_s": 0.96}"#).unwrap();
        fs::create_dir_all(b.join("m1")).unwrap();
        fs::write(b.join("m1").join(MODEL_MARKER), r#"{"classes": ["other"]}"#).unwrap();
        fs::create_dir_all(b.join("A0")).unwrap();
        fs::write(b.join("A0").join(MODEL_MARKER), r#"{"classes": ["x"], "description": "d"}"#).unwrap();
        fs::create_dir_all(b.join("broken")).unwrap();
        fs::write(b.join("broken").join(MODEL_MARKER), "not json").unwrap();
        fs::create_dir_all(b.join(".m2.download")).unwrap();
        fs::write(b.join(".m2.download").join(MODEL_MARKER), r#"{"classes": []}"#).unwrap();

        let models = list_models(&[a, b]);
        assert_eq!(models.iter().map(|m| m.name.as_str()).collect::<Vec<_>>(), ["A0", "m1"]);
        assert_eq!(models[1].classes, ["ins_buzz", "human"]);
        assert_eq!(models[1].framelength_s, Some(0.96));
        assert_eq!(models[0].description.as_deref(), Some("d"));
        assert!(!models[1].has_fp16);
    }

    #[test]
    fn the_command_line_ends_with_the_classes() {
        let req = RunRequest {
            app_path: String::new(),
            modelname: "balanced_v1".into(),
            classes_out: vec!["ins_buzz".into(), "human".into()],
            gain: 1.5,
            full_quality_decode: false,
            dir_audio: "/media".into(),
            dir_out: "/results".into(),
            file: "site A/rec.wav".into(),
            use_gpu: true,
            fp16: true,
            low_priority: false,
            write_manifest: false,
        };
        let args = run_args(&req);
        let after = |flag: &str| args[args.iter().position(|a| a == flag).unwrap() + 1].clone();
        assert_eq!(after("--only"), "site A/rec.wav");
        assert_eq!(after("--gain"), "1.5");
        assert_eq!(after("--analyzers_gpu"), "1");
        assert_eq!(after("--analyzers_cpu"), "0");
        assert_eq!(after("--low_priority"), "false");
        assert_eq!(after("--write_manifest"), "false");
        assert_eq!(&args[args.len() - 3..], ["--classes_out", "ins_buzz", "human"]);
    }

    #[test]
    fn progress_lines_are_events_and_the_rest_is_log() {
        match classify_line(r#"BDPROGRESS {"event": "chunk_done", "chunk_end": 5.0}"#) {
            RunEvent::Progress { event } => assert_eq!(event["chunk_end"], 5.0),
            _ => panic!("not progress"),
        }
        assert!(matches!(classify_line("BDPROGRESS {broken"), RunEvent::Log { .. }));
        assert!(matches!(classify_line("INFO something"), RunEvent::Log { .. }));
    }
}
