use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

// ---------------------------------------------------------------------------
// 通用类型
// ---------------------------------------------------------------------------

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GitEnvStatus {
    installed: bool,
    version: Option<String>,
    git_path: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppErrorInfo {
    code: String,
    message: String,
    detail: Option<String>,
}

impl AppErrorInfo {
    fn new(code: &str, message: impl Into<String>, detail: Option<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            detail,
        }
    }
}

type AppResult<T> = Result<T, AppErrorInfo>;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InitConfig {
    pub user_name: String,
    pub user_email: String,
    pub proxy: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub repo_url: String,
    pub repo_name: String,
    pub local_path: String,
    /// 毫秒时间戳，前端负责格式化
    pub cloned_at: u64,
    pub init_status: String,
    pub init_config: Option<InitConfig>,
    pub initialized_at: Option<u64>,
    pub last_error: Option<AppErrorInfo>,
    /// 列表返回时由后端实时计算，不参与持久化语义
    #[serde(default)]
    pub path_exists: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloneRequest {
    repo_url: String,
    parent_dir: String,
    proxy: Option<String>,
    branch: Option<String>,
    depth: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitRequest {
    id: String,
    user_name: String,
    user_email: String,
    proxy: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetPreview {
    repo_name: String,
    final_path: String,
    exists: bool,
    non_empty: bool,
    duplicate_of: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProxyEntry {
    pub id: String,
    pub name: String,
    /// http / https / socks5 / socks5h（保存时由最终 URL 决定）
    pub protocol: String,
    /// 归一化后的完整地址，如 http://127.0.0.1:7897
    pub url: String,
    pub created_at: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyInput {
    /// 为空表示新建
    pub id: Option<String>,
    pub name: String,
    pub protocol: String,
    pub url: String,
}

/// 常用 Git 身份（user.name / user.email），初始化项目时下拉选择
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct IdentityEntry {
    pub id: String,
    pub name: String,
    pub email: String,
    /// 默认身份：初始化弹窗打开时自动选中
    #[serde(default)]
    pub is_default: bool,
    pub created_at: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityInput {
    /// 为空表示新建
    pub id: Option<String>,
    pub name: String,
    pub email: String,
    #[serde(default)]
    pub is_default: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CloneProgress {
    task_id: String,
    phase: String,
    percent: Option<u32>,
    rate: Option<String>,
    line: String,
}

// ---------------------------------------------------------------------------
// 全局状态
// ---------------------------------------------------------------------------

struct CloneHandle {
    /// 预留：多任务并发时用于精确取消对应子进程
    #[allow(dead_code)]
    task_id: String,
    child: Arc<Mutex<Child>>,
}

#[derive(Default)]
struct AppState {
    git: Mutex<Option<PathBuf>>,
    cloning: Mutex<Option<CloneHandle>>,
    cancelled: Mutex<bool>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn err(code: &str, message: impl Into<String>) -> AppErrorInfo {
    AppErrorInfo::new(code, message, None)
}

// ---------------------------------------------------------------------------
// Git 可执行文件定位
// ---------------------------------------------------------------------------

fn find_git_binary() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = vec![PathBuf::from("git")];
    if cfg!(windows) {
        if let Ok(program_files) = std::env::var("ProgramFiles") {
            candidates.push(
                PathBuf::from(program_files)
                    .join("Git")
                    .join("cmd")
                    .join("git.exe"),
            );
        }
        if let Ok(program_files_x86) = std::env::var("ProgramFiles(x86)") {
            candidates.push(
                PathBuf::from(program_files_x86)
                    .join("Git")
                    .join("cmd")
                    .join("git.exe"),
            );
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            candidates.push(
                PathBuf::from(local_app_data)
                    .join("Programs")
                    .join("Git")
                    .join("cmd")
                    .join("git.exe"),
            );
        }
    }
    candidates.into_iter().find(|candidate| {
        Command::new(candidate)
            .arg("--version")
            .output()
            .map(|out| out.status.success())
            .unwrap_or(false)
    })
}

fn resolve_git(app: &AppHandle) -> AppResult<PathBuf> {
    let state = app.state::<AppState>();
    if let Some(path) = state.git.lock().ok().and_then(|guard| guard.clone()) {
        return Ok(path);
    }
    match find_git_binary() {
        Some(path) => {
            if let Ok(mut guard) = state.git.lock() {
                *guard = Some(path.clone());
            }
            Ok(path)
        }
        None => Err(err(
            "GIT_NOT_FOUND",
            "未检测到 Git，请先安装 Git 后重试",
        )),
    }
}

/// 构造 git 命令；Windows 下抑制控制台窗口闪出
fn git_cmd(git: &Path) -> Command {
    let mut cmd = Command::new(git);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    // GUI 场景下不允许交互式输入，避免进程挂死
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd
}

/// 启动自检：检测 Git 是否已安装，返回版本与可执行路径
#[tauri::command]
fn check_git_env(app: AppHandle) -> GitEnvStatus {
    match find_git_binary() {
        Some(git_path) => {
            if let Ok(mut guard) = app.state::<AppState>().git.lock() {
                *guard = Some(git_path.clone());
            }
            let version = Command::new(&git_path)
                .arg("--version")
                .output()
                .ok()
                .and_then(|out| String::from_utf8(out.stdout).ok())
                .map(|s| s.trim().to_string())
                .and_then(|s| s.strip_prefix("git version ").map(|v| v.to_string()));
            GitEnvStatus {
                installed: true,
                version,
                git_path: Some(git_path.display().to_string()),
            }
        }
        None => GitEnvStatus {
            installed: false,
            version: None,
            git_path: None,
        },
    }
}

// ---------------------------------------------------------------------------
// 仓库地址解析与归一化
// ---------------------------------------------------------------------------

struct RepoInfo {
    url: String,
    /// 预留：归一化后的仓库串，便于后续去重 / 比对
    #[allow(dead_code)]
    normalized: String,
    name: String,
    is_ssh: bool,
}

fn clean_path_segment(raw: &str) -> &str {
    let mut p = raw;
    if let Some(idx) = p.find(['?', '#']) {
        p = &p[..idx];
    }
    p.trim_matches('/')
}

fn split_https(rest: &str) -> Option<(String, String)> {
    let rest = clean_path_segment(rest);
    let mut parts = rest.splitn(2, '/');
    let host = parts.next()?.to_string();
    let path = parts.next().unwrap_or("").to_string();
    if host.is_empty() || path.is_empty() {
        return None;
    }
    Some((host, path))
}

fn split_ssh_url(rest: &str) -> Option<(String, String)> {
    // ssh://git@host:port/path 或 ssh://host/path
    let rest = clean_path_segment(rest);
    let mut parts = rest.splitn(2, '/');
    let authority = parts.next()?.to_string();
    let path = parts.next().unwrap_or("").to_string();
    let host_port = authority.rsplit('@').next().unwrap_or(&authority).to_string();
    let host = host_port.split(':').next().unwrap_or("").to_string();
    if host.is_empty() || path.is_empty() {
        return None;
    }
    Some((host, path))
}

fn split_scp(rest: &str) -> Option<(String, String)> {
    // git@host:org/repo.git
    let (authority, path) = rest.split_once(':')?;
    let host = authority.rsplit('@').next().unwrap_or(authority).to_string();
    let path = clean_path_segment(path).to_string();
    if host.is_empty() || path.is_empty() {
        return None;
    }
    Some((host, path))
}

fn parse_repo_url(raw: &str) -> AppResult<RepoInfo> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(err("INVALID_URL", "请填写仓库地址"));
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("http://") {
        return Err(err(
            "UNSUPPORTED_PROTOCOL",
            "不支持 http:// 协议，请改用 https://",
        ));
    }
    if lower.starts_with("git://") {
        return Err(err(
            "UNSUPPORTED_PROTOCOL",
            "不支持 git:// 协议，请改用 https:// 或 SSH",
        ));
    }
    if lower.starts_with("file://") {
        return Err(err("UNSUPPORTED_PROTOCOL", "不支持本地 file:// 地址"));
    }

    let parsed = if let Some(rest) = s.strip_prefix("https://") {
        split_https(rest).map(|(h, p)| (h, p, false))
    } else if let Some(rest) = s.strip_prefix("ssh://") {
        split_ssh_url(rest).map(|(h, p)| (h, p, true))
    } else if s.contains(':') && !s.contains("://") {
        split_scp(s).map(|(h, p)| (h, p, true))
    } else {
        None
    };

    let (host, path, is_ssh) = parsed.ok_or_else(|| {
        err(
            "INVALID_URL",
            "仓库地址格式不正确，示例：https://github.com/org/repo.git 或 git@github.com:org/repo.git",
        )
    })?;

    let path_no_git = path.strip_suffix(".git").unwrap_or(&path).to_string();
    let name = path_no_git
        .rsplit('/')
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if name.is_empty() {
        return Err(err("INVALID_URL", "无法从地址中解析出仓库名"));
    }
    if name.chars().any(|c| {
        c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
    }) {
        return Err(err(
            "INVALID_URL",
            format!("仓库名「{}」包含非法字符，无法作为目录名", name),
        ));
    }

    Ok(RepoInfo {
        url: s.to_string(),
        normalized: format!("{}/{}", host.to_ascii_lowercase(), path_no_git.to_ascii_lowercase()),
        name,
        is_ssh,
    })
}

fn normalize_proxy(raw: &str) -> AppResult<String> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(err("PROXY_ERROR", "代理地址为空"));
    }
    let with_scheme = if s.contains("://") {
        s.to_string()
    } else {
        format!("http://{}", s)
    };
    let lower = with_scheme.to_ascii_lowercase();
    let rest = if let Some(r) = with_scheme.strip_prefix("http://") {
        r
    } else if let Some(r) = with_scheme.strip_prefix("https://") {
        r
    } else if let Some(r) = with_scheme.strip_prefix("socks5://") {
        r
    } else if let Some(r) = with_scheme.strip_prefix("socks5h://") {
        r
    } else {
        return Err(err(
            "PROXY_ERROR",
            "仅支持 http / https / socks5 代理，例如 127.0.0.1:7897",
        ));
    };
    let (host, port) = rest.rsplit_once(':').ok_or_else(|| {
        err("PROXY_ERROR", "代理需带端口，例如 127.0.0.1:7897")
    })?;
    if host.trim().is_empty() {
        return Err(err("PROXY_ERROR", "代理主机为空"));
    }
    match port.trim().parse::<u16>() {
        Ok(p) if p > 0 => {}
        _ => return Err(err("PROXY_ERROR", "代理端口不合法（1-65535）")),
    }
    let _ = lower;
    Ok(with_scheme.trim_end_matches('/').to_string())
}

// ---------------------------------------------------------------------------
// 历史记录持久化
// ---------------------------------------------------------------------------

fn history_file(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法定位应用数据目录", Some(e.to_string())))?;
    fs::create_dir_all(&dir)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法创建应用数据目录", Some(e.to_string())))?;
    Ok(dir.join("history.json"))
}

fn load_history(app: &AppHandle) -> Vec<ProjectRecord> {
    let Ok(path) = history_file(app) else {
        return Vec::new();
    };
    let Ok(text) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<ProjectRecord>>(&text).unwrap_or_default()
}

fn save_history(app: &AppHandle, items: &[ProjectRecord]) -> AppResult<()> {
    let path = history_file(app)?;
    let json = serde_json::to_string_pretty(items)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "历史记录序列化失败", Some(e.to_string())))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "历史记录写入失败", Some(e.to_string())))?;
    fs::rename(&tmp, &path)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "历史记录保存失败", Some(e.to_string())))?;
    Ok(())
}

#[tauri::command]
fn list_history(app: AppHandle) -> Vec<ProjectRecord> {
    let mut items = load_history(&app);
    for item in items.iter_mut() {
        item.path_exists = Path::new(&item.local_path).is_dir();
    }
    items.sort_by(|a, b| b.cloned_at.cmp(&a.cloned_at));
    items
}

#[tauri::command]
fn delete_history(app: AppHandle, id: String) -> AppResult<Vec<ProjectRecord>> {
    let mut items = load_history(&app);
    items.retain(|item| item.id != id);
    save_history(&app, &items)?;
    Ok(items)
}

// ---------------------------------------------------------------------------
// 代理配置持久化
// ---------------------------------------------------------------------------

const PROXY_PROTOCOLS: [&str; 4] = ["http", "https", "socks5", "socks5h"];

fn proxies_file(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法定位应用数据目录", Some(e.to_string())))?;
    fs::create_dir_all(&dir)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法创建应用数据目录", Some(e.to_string())))?;
    Ok(dir.join("proxies.json"))
}

fn load_proxies(app: &AppHandle) -> Vec<ProxyEntry> {
    let Ok(path) = proxies_file(app) else {
        return Vec::new();
    };
    let Ok(text) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let mut items = serde_json::from_str::<Vec<ProxyEntry>>(&text).unwrap_or_default();
    items.sort_by_key(|item| item.created_at);
    items
}

fn save_proxies(app: &AppHandle, items: &[ProxyEntry]) -> AppResult<()> {
    let path = proxies_file(app)?;
    let json = serde_json::to_string_pretty(items)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "代理配置序列化失败", Some(e.to_string())))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "代理配置写入失败", Some(e.to_string())))?;
    fs::rename(&tmp, &path)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "代理配置保存失败", Some(e.to_string())))?;
    Ok(())
}

fn protocol_of_proxy(url: &str) -> String {
    url.split("://")
        .next()
        .unwrap_or("http")
        .to_ascii_lowercase()
}

/// 把「协议 + 地址输入」拼成可用的代理 URL 并校验。
/// 若地址本身已带 scheme（如 socks5://x:1080），以地址里的为准。
fn build_proxy_url(protocol: &str, raw: &str) -> AppResult<String> {
    let host = raw.trim();
    if host.is_empty() {
        return Err(err("PROXY_ERROR", "代理地址不能为空"));
    }
    let proto = protocol.trim().to_ascii_lowercase();
    if !PROXY_PROTOCOLS.contains(&proto.as_str()) {
        return Err(err(
            "PROXY_ERROR",
            "代理协议仅支持 http / https / socks5 / socks5h",
        ));
    }
    let candidate = if host.contains("://") {
        host.to_string()
    } else {
        format!("{}://{}", proto, host)
    };
    normalize_proxy(&candidate)
}

fn default_proxy_name(url: &str) -> String {
    url.split("://").nth(1).unwrap_or(url).to_string()
}

#[tauri::command]
fn list_proxies(app: AppHandle) -> Vec<ProxyEntry> {
    load_proxies(&app)
}

#[tauri::command]
fn save_proxy(app: AppHandle, input: ProxyInput) -> AppResult<Vec<ProxyEntry>> {
    let url = build_proxy_url(&input.protocol, &input.url)?;
    let protocol = protocol_of_proxy(&url);
    let trimmed_name = input.name.trim();
    let name = if trimmed_name.is_empty() {
        default_proxy_name(&url)
    } else {
        trimmed_name.to_string()
    };

    let mut items = load_proxies(&app);
    match input.id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(id) => {
            let index = items
                .iter()
                .position(|item| item.id == id)
                .ok_or_else(|| err("PROXY_ERROR", "要修改的代理已不存在，可能已被删除"))?;
            items[index].name = name;
            items[index].protocol = protocol;
            items[index].url = url;
        }
        None => {
            let base = now_ms();
            let mut id = base.to_string();
            let mut bump = 0u32;
            while items.iter().any(|item| item.id == id) {
                bump += 1;
                id = format!("{}-{}", base, bump);
            }
            items.push(ProxyEntry {
                id,
                name,
                protocol,
                url,
                created_at: now_ms(),
            });
        }
    }
    items.sort_by_key(|item| item.created_at);
    save_proxies(&app, &items)?;
    Ok(items)
}

#[tauri::command]
fn delete_proxy(app: AppHandle, id: String) -> AppResult<Vec<ProxyEntry>> {
    let mut items = load_proxies(&app);
    items.retain(|item| item.id != id);
    save_proxies(&app, &items)?;
    Ok(items)
}

// ---------------------------------------------------------------------------
// Git 身份（user.name / user.email）配置
// ---------------------------------------------------------------------------

fn identities_file(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法定位应用数据目录", Some(e.to_string())))?;
    fs::create_dir_all(&dir)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "无法创建应用数据目录", Some(e.to_string())))?;
    Ok(dir.join("identities.json"))
}

fn load_identities(app: &AppHandle) -> Vec<IdentityEntry> {
    let Ok(path) = identities_file(app) else {
        return Vec::new();
    };
    let Ok(text) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let mut items = serde_json::from_str::<Vec<IdentityEntry>>(&text).unwrap_or_default();
    items.sort_by_key(|item| item.created_at);
    items
}

fn save_identities(app: &AppHandle, items: &[IdentityEntry]) -> AppResult<()> {
    let path = identities_file(app)?;
    let json = serde_json::to_string_pretty(items)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "身份配置序列化失败", Some(e.to_string())))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "身份配置写入失败", Some(e.to_string())))?;
    fs::rename(&tmp, &path)
        .map_err(|e| AppErrorInfo::new("IO_ERROR", "身份配置保存失败", Some(e.to_string())))?;
    Ok(())
}

/// git config 的值会写进 INI 风格的文件，换行/控制字符会直接破坏配置文件
fn has_control_chars(value: &str) -> bool {
    value.chars().any(|c| c.is_control())
}

fn validate_identity(name: &str, email: &str) -> AppResult<()> {
    if name.is_empty() {
        return Err(err("INIT_FAILED", "Git 用户名不能为空"));
    }
    if name.chars().count() > 100 {
        return Err(err("INIT_FAILED", "Git 用户名过长（最多 100 字）"));
    }
    if has_control_chars(name) {
        return Err(err("INIT_FAILED", "Git 用户名不能包含换行或控制字符"));
    }
    if email.is_empty() {
        return Err(err("INIT_FAILED", "Git 邮箱不能为空"));
    }
    if email.chars().count() > 200 {
        return Err(err("INIT_FAILED", "Git 邮箱过长（最多 200 字）"));
    }
    if has_control_chars(email) || email.chars().any(char::is_whitespace) {
        return Err(err("INIT_FAILED", "Git 邮箱不能包含空格或换行"));
    }
    let (local, domain) = email
        .split_once('@')
        .ok_or_else(|| err("INIT_FAILED", "Git 邮箱格式不正确"))?;
    if local.is_empty() || domain.is_empty() || !domain.contains('.') {
        return Err(err("INIT_FAILED", "Git 邮箱格式不正确"));
    }
    Ok(())
}

#[tauri::command]
fn list_identities(app: AppHandle) -> Vec<IdentityEntry> {
    load_identities(&app)
}

#[tauri::command]
fn save_identity(app: AppHandle, input: IdentityInput) -> AppResult<Vec<IdentityEntry>> {
    let name = input.name.trim().to_string();
    let email = input.email.trim().to_string();
    validate_identity(&name, &email)?;

    let mut items = load_identities(&app);
    let target_id = match input.id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(id) => {
            let index = items
                .iter()
                .position(|item| item.id == id)
                .ok_or_else(|| err("INIT_FAILED", "要修改的身份已不存在，可能已被删除"))?;
            items[index].name = name;
            items[index].email = email;
            items[index].is_default = input.is_default;
            items[index].id.clone()
        }
        None => {
            let base = now_ms();
            let mut id = base.to_string();
            let mut bump = 0u32;
            while items.iter().any(|item| item.id == id) {
                bump += 1;
                id = format!("{}-{}", base, bump);
            }
            items.push(IdentityEntry {
                id: id.clone(),
                name,
                email,
                is_default: input.is_default,
                created_at: now_ms(),
            });
            id
        }
    };

    // 默认身份全局唯一：勾选新的就取消旧的
    if input.is_default {
        for item in items.iter_mut() {
            item.is_default = item.id == target_id;
        }
    }

    items.sort_by_key(|item| item.created_at);
    save_identities(&app, &items)?;
    Ok(items)
}

#[tauri::command]
fn delete_identity(app: AppHandle, id: String) -> AppResult<Vec<IdentityEntry>> {
    let mut items = load_identities(&app);
    let was_default = items
        .iter()
        .any(|item| item.id == id && item.is_default);
    items.retain(|item| item.id != id);
    // 删掉的是默认身份时，交给最早的一条兜底，避免初始化弹窗没有默认值
    if was_default {
        if let Some(first) = items.first_mut() {
            first.is_default = true;
        }
    }
    save_identities(&app, &items)?;
    Ok(items)
}

// ---------------------------------------------------------------------------
// 目标目录预览 / 校验
// ---------------------------------------------------------------------------

fn dir_is_empty(path: &Path) -> bool {
    match fs::read_dir(path) {
        Ok(mut entries) => entries.next().is_none(),
        Err(_) => false,
    }
}

fn inspect(repo_url: &str, parent_dir: &str) -> AppResult<(RepoInfo, PathBuf)> {
    let info = parse_repo_url(repo_url)?;
    if parent_dir.trim().is_empty() {
        return Err(err("INVALID_PATH", "请选择本地存放目录"));
    }
    // 统一分隔符，避免出现 "D:/a\b" 这类混用路径
    let normalized_parent = parent_dir.trim().replace('/', std::path::MAIN_SEPARATOR_STR);
    let parent = PathBuf::from(normalized_parent);
    if !parent.is_dir() {
        return Err(err(
            "INVALID_PATH",
            "存放目录不存在或不是文件夹，请重新选择",
        ));
    }
    let final_path = parent.join(&info.name);
    Ok((info, final_path))
}

#[tauri::command]
fn inspect_target(app: AppHandle, repo_url: String, parent_dir: String) -> AppResult<TargetPreview> {
    let (info, final_path) = inspect(&repo_url, &parent_dir)?;
    let exists = final_path.exists();
    let non_empty = exists && final_path.is_dir() && !dir_is_empty(&final_path);
    let duplicate_of = load_history(&app)
        .into_iter()
        .find(|item| item.repo_url == info.url || item.local_path == final_path.display().to_string())
        .map(|item| item.local_path);
    Ok(TargetPreview {
        repo_name: info.name,
        final_path: final_path.display().to_string(),
        exists,
        non_empty,
        duplicate_of,
    })
}

// ---------------------------------------------------------------------------
// clone
// ---------------------------------------------------------------------------

/// 按 \r 与 \n 同时切分输出流（git 进度用 \r 刷新）
fn read_stream<R: Read>(reader: R, mut on_line: impl FnMut(String)) {
    let mut buf_reader = BufReader::new(reader);
    let mut buf: Vec<u8> = Vec::with_capacity(256);
    let mut byte = [0u8; 1];
    loop {
        match buf_reader.read(&mut byte) {
            Ok(0) => break,
            Ok(_) => {
                if byte[0] == b'\n' || byte[0] == b'\r' {
                    if !buf.is_empty() {
                        on_line(String::from_utf8_lossy(&buf).to_string());
                        buf.clear();
                    }
                } else {
                    buf.push(byte[0]);
                }
            }
            Err(_) => break,
        }
    }
    if !buf.is_empty() {
        on_line(String::from_utf8_lossy(&buf).to_string());
    }
}

fn parse_percent(line: &str) -> Option<u32> {
    let idx = line.find('%')?;
    let head = &line[..idx];
    let digits: String = head
        .chars()
        .rev()
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    digits.parse::<u32>().ok()
}

fn parse_rate(line: &str) -> Option<String> {
    // 形如 "1.20 MiB | 2.00 MiB/s"
    if let Some((_, right)) = line.rsplit_once('|') {
        let r = right.trim();
        if !r.is_empty() {
            return Some(r.to_string());
        }
    }
    None
}

fn phase_of(line: &str) -> &'static str {
    let l = line.to_ascii_lowercase();
    if l.contains("receiving objects") {
        "receiving"
    } else if l.contains("resolving deltas") {
        "deltas"
    } else if l.contains("updating files") || l.contains("checking out") {
        "checkout"
    } else if l.contains("cloning into") {
        "starting"
    } else {
        "resolving"
    }
}

fn classify_failure(detail: &str, proxy_used: bool) -> AppErrorInfo {
    let l = detail.to_ascii_lowercase();
    let code = if l.contains("authentication failed")
        || l.contains("could not read username")
        || l.contains("could not read password")
        || l.contains("permission denied (publickey)")
        || l.contains("terminal prompts disabled")
        || l.contains("access denied")
        || l.contains("401")
    {
        "AUTH_FAILED"
    } else if l.contains("no space left") || l.contains("disk full") {
        "DISK_FULL"
    } else if l.contains("already exists and is not an empty directory") {
        "DIR_NOT_EMPTY"
    } else if l.contains("could not resolve host") || l.contains("connection refused") {
        if proxy_used {
            "PROXY_ERROR"
        } else {
            "NETWORK_ERROR"
        }
    } else if l.contains("failed to connect") || l.contains("unable to access")
        || l.contains("recv failure") || l.contains("timeout")
    {
        if proxy_used {
            "PROXY_ERROR"
        } else {
            "NETWORK_ERROR"
        }
    } else {
        "CLONE_FAILED"
    };
    let message = match code {
        "AUTH_FAILED" => "认证失败：私有仓库需要有效凭据，请先在系统中登录 Git 凭据",
        "DISK_FULL" => "磁盘空间不足，无法完成拉取",
        "DIR_NOT_EMPTY" => "目标目录已存在且非空",
        "PROXY_ERROR" => "代理连接失败，请检查代理地址与端口",
        "NETWORK_ERROR" => "网络连接失败，请检查网络或代理设置",
        _ => "拉取失败，请查看下方日志",
    };
    AppErrorInfo::new(
        code,
        message,
        if detail.trim().is_empty() {
            None
        } else {
            Some(detail.trim().to_string())
        },
    )
}

fn run_clone(
    app: AppHandle,
    git: PathBuf,
    req_meta: RepoInfo,
    final_path: PathBuf,
    proxy: Option<String>,
    branch: Option<String>,
    depth: Option<u32>,
    task_id: String,
) -> AppResult<()> {
    if final_path.exists() {
        if !final_path.is_dir() {
            return Err(err("DIR_NOT_EMPTY", "目标路径已被同名文件占用"));
        }
        if !dir_is_empty(&final_path) {
            return Err(err("DIR_NOT_EMPTY", "目标目录已存在且非空"));
        }
    }

    let mut cmd = git_cmd(&git);
    cmd.arg("-c").arg("core.quotepath=false");
    let proxy_for_git = if req_meta.is_ssh { None } else { proxy.clone() };
    if let Some(p) = &proxy_for_git {
        // 环境变量优先级高于 -c 配置：不清掉的话，系统里的 HTTP_PROXY / NO_PROXY
        // 会让用户在界面上选的代理被静默忽略。
        for key in [
            "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy",
            "NO_PROXY", "no_proxy",
        ] {
            cmd.env_remove(key);
        }
        let _ = app.emit(
            "clone-progress",
            CloneProgress {
                task_id: task_id.clone(),
                phase: "starting".into(),
                percent: None,
                rate: None,
                line: format!("使用代理 {}", p),
            },
        );
        cmd.arg("-c").arg(format!("http.proxy={}", p));
        cmd.arg("-c").arg(format!("https.proxy={}", p));
    }
    if req_meta.is_ssh && proxy.is_some() {
        let _ = app.emit(
            "clone-progress",
            CloneProgress {
                task_id: task_id.clone(),
                phase: "resolving".into(),
                percent: None,
                rate: None,
                line: "提示：SSH 仓库不走 http 代理，已忽略代理设置".into(),
            },
        );
    }
    cmd.arg("clone").arg("--progress");
    if let Some(b) = &branch {
        if !b.trim().is_empty() {
            cmd.arg("--branch").arg(b.trim());
        }
    }
    if let Some(d) = depth {
        if d > 0 {
            cmd.arg("--depth").arg(d.to_string());
        }
    }
    cmd.arg("--")
        .arg(&req_meta.url)
        .arg(&final_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| {
        AppErrorInfo::new("CLONE_FAILED", "无法启动 git 进程", Some(e.to_string()))
    })?;
    let stderr = child.stderr.take();
    let stdout = child.stdout.take();
    let child = Arc::new(Mutex::new(child));

    if let Ok(mut guard) = app.state::<AppState>().cloning.lock() {
        *guard = Some(CloneHandle {
            task_id: task_id.clone(),
            child: child.clone(),
        });
    }
    if let Ok(mut guard) = app.state::<AppState>().cancelled.lock() {
        *guard = false;
    }

    let tail = Arc::new(Mutex::new(String::new()));
    let tail_for_out = tail.clone();
    let stdout_thread = stdout.map(|out| {
        std::thread::spawn(move || {
            read_stream(out, |line| {
                if let Ok(mut t) = tail_for_out.lock() {
                    t.push_str(&line);
                    t.push('\n');
                }
            });
        })
    });

    if let Some(serr) = stderr {
        let app_emit = app.clone();
        let tail_for_err = tail.clone();
        let tid = task_id.clone();
        read_stream(serr, |line| {
            let trimmed = line.trim().to_string();
            if trimmed.is_empty() {
                return;
            }
            if let Ok(mut t) = tail_for_err.lock() {
                // 只保留尾部若干字符，避免无限增长
                t.push_str(&trimmed);
                t.push('\n');
                if t.len() > 8000 {
                    let drain = t.len() - 8000;
                    *t = t.chars().skip(drain).collect();
                }
            }
            let _ = app_emit.emit(
                "clone-progress",
                CloneProgress {
                    task_id: tid.clone(),
                    phase: phase_of(&trimmed).to_string(),
                    percent: parse_percent(&trimmed),
                    rate: parse_rate(&trimmed),
                    line: trimmed,
                },
            );
        });
    }

    if let Some(handle) = stdout_thread {
        let _ = handle.join();
    }

    let status = {
        let mut guard = child.lock().unwrap();
        guard.wait()
    };
    if let Ok(mut guard) = app.state::<AppState>().cloning.lock() {
        *guard = None;
    }

    let cancelled = app
        .state::<AppState>()
        .cancelled
        .lock()
        .map(|g| *g)
        .unwrap_or(false);
    if cancelled {
        // 清理不完整的目录
        let _ = fs::remove_dir_all(&final_path);
        return Err(err("CANCELLED", "已取消拉取"));
    }

    match status {
        Ok(s) if s.success() => Ok(()),
        Ok(_) => {
            let detail = tail.lock().map(|t| t.clone()).unwrap_or_default();
            let _ = fs::remove_dir_all(&final_path);
            let mut info = classify_failure(&detail, proxy_for_git.is_some());
            if info.detail.is_none() {
                info.detail = Some("git clone 返回非零退出码".into());
            }
            Err(info)
        }
        Err(e) => Err(AppErrorInfo::new(
            "CLONE_FAILED",
            "等待 git 进程结束时出错",
            Some(e.to_string()),
        )),
    }
}

#[tauri::command]
async fn clone_repo(app: AppHandle, req: CloneRequest) -> AppResult<ProjectRecord> {
    let git = resolve_git(&app)?;
    let (info, final_path) = inspect(&req.repo_url, &req.parent_dir)?;

    let proxy = match req.proxy.as_deref() {
        Some(p) if !p.trim().is_empty() => Some(normalize_proxy(p)?),
        _ => None,
    };

    // 重复项目校验
    let existing = load_history(&app);
    let final_str = final_path.display().to_string();
    if let Some(dup) = existing
        .iter()
        .find(|item| item.repo_url == info.url || item.local_path == final_str)
    {
        return Err(AppErrorInfo::new(
            "DUPLICATE_PROJECT",
            "该仓库已在历史记录中",
            Some(format!("已存在：{}", dup.local_path)),
        ));
    }

    let task_id = format!("{}-{}", now_ms(), info.name);
    let started = now_ms();
    let app_for_task = app.clone();
    let url_for_emit = info.url.clone();
    let name_for_emit = info.name.clone();
    let branch_for_record = req.branch.clone().filter(|b| !b.trim().is_empty());

    let run = tauri::async_runtime::spawn_blocking(move || {
        let _ = app_for_task.emit(
            "clone-progress",
            CloneProgress {
                task_id: task_id.clone(),
                phase: "starting".into(),
                percent: None,
                rate: None,
                line: format!("git clone {} → {}", url_for_emit, final_path.display()),
            },
        );
        run_clone(
            app_for_task,
            git,
            info,
            final_path,
            proxy,
            branch_for_record,
            req.depth,
            task_id,
        )
    })
    .await
    .map_err(|e| AppErrorInfo::new("CLONE_FAILED", "拉取任务异常终止", Some(e.to_string())))?;

    run?;

    let record = ProjectRecord {
        id: format!("{}-{}", started, name_for_emit),
        repo_url: req.repo_url.trim().to_string(),
        repo_name: name_for_emit,
        local_path: final_str,
        cloned_at: now_ms(),
        init_status: "uninitialized".into(),
        init_config: None,
        initialized_at: None,
        last_error: None,
        path_exists: true,
    };

    let mut items = load_history(&app);
    items.insert(0, record.clone());
    save_history(&app, &items)?;

    let _ = app.emit(
        "clone-progress",
        CloneProgress {
            task_id: format!("{}-done", record.id),
            phase: "done".into(),
            percent: Some(100),
            rate: None,
            line: "拉取完成".into(),
        },
    );

    Ok(record)
}

#[tauri::command]
fn cancel_clone(app: AppHandle) -> AppResult<()> {
    let state = app.state::<AppState>();
    if let Ok(mut flag) = state.cancelled.lock() {
        *flag = true;
    }
    if let Ok(guard) = state.cloning.lock() {
        if let Some(handle) = guard.as_ref() {
            if let Ok(mut child) = handle.child.lock() {
                let _ = child.kill();
                return Ok(());
            }
        }
    }
    Err(err("CANCELLED", "当前没有进行中的拉取任务"))
}

// ---------------------------------------------------------------------------
// 项目初始化（git config --local）
// ---------------------------------------------------------------------------

fn git_config_get(git: &Path, dir: &Path, key: &str) -> Option<String> {
    let out = git_cmd(git)
        .arg("-C")
        .arg(dir)
        .arg("config")
        .arg("--local")
        .arg("--get")
        .arg(key)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let value = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

fn git_config_set(git: &Path, dir: &Path, key: &str, value: &str) -> AppResult<()> {
    let out = git_cmd(git)
        .arg("-C")
        .arg(dir)
        .arg("config")
        .arg("--local")
        .arg(key)
        .arg(value)
        .output()
        .map_err(|e| AppErrorInfo::new("INIT_FAILED", "无法执行 git config", Some(e.to_string())))?;
    if out.status.success() {
        return Ok(());
    }
    let detail = String::from_utf8_lossy(&out.stderr).trim().to_string();
    Err(AppErrorInfo::new(
        "INIT_FAILED",
        format!("写入 {} 失败", key),
        if detail.is_empty() { None } else { Some(detail) },
    ))
}

fn git_config_unset(git: &Path, dir: &Path, key: &str) {
    let _ = git_cmd(git)
        .arg("-C")
        .arg(dir)
        .arg("config")
        .arg("--local")
        .arg("--unset")
        .arg(key)
        .output();
}

#[tauri::command]
fn apply_git_init(app: AppHandle, req: InitRequest) -> AppResult<ProjectRecord> {
    let git = resolve_git(&app)?;
    let name = req.user_name.trim();
    let email = req.user_email.trim();
    validate_identity(name, email)?;
    let proxy = match req.proxy.as_deref() {
        Some(p) if !p.trim().is_empty() => Some(normalize_proxy(p)?),
        _ => None,
    };

    let mut items = load_history(&app);
    let index = items
        .iter()
        .position(|item| item.id == req.id)
        .ok_or_else(|| err("INIT_FAILED", "历史记录不存在，可能已被删除"))?;
    let dir = PathBuf::from(&items[index].local_path);
    if !dir.is_dir() {
        let info = err("INIT_FAILED", "项目目录不存在，请确认是否被移动或删除");
        items[index].init_status = "failed".into();
        items[index].last_error = Some(info.clone());
        let _ = save_history(&app, &items);
        return Err(info);
    }
    if !dir.join(".git").exists() {
        let info = err("INIT_FAILED", "该目录不是 Git 仓库（缺少 .git）");
        items[index].init_status = "failed".into();
        items[index].last_error = Some(info.clone());
        let _ = save_history(&app, &items);
        return Err(info);
    }

    // 记录旧值用于失败回滚
    let old_name = git_config_get(&git, &dir, "user.name");
    let old_email = git_config_get(&git, &dir, "user.email");
    let old_http = git_config_get(&git, &dir, "http.proxy");
    let old_https = git_config_get(&git, &dir, "https.proxy");

    let rollback = |git: &Path| {
        match &old_name {
            Some(v) => git_config_set(git, &dir, "user.name", v).ok(),
            None => {
                git_config_unset(git, &dir, "user.name");
                None
            }
        };
        match &old_email {
            Some(v) => git_config_set(git, &dir, "user.email", v).ok(),
            None => {
                git_config_unset(git, &dir, "user.email");
                None
            }
        };
        match &old_http {
            Some(v) => git_config_set(git, &dir, "http.proxy", v).ok(),
            None => {
                git_config_unset(git, &dir, "http.proxy");
                None
            }
        };
        match &old_https {
            Some(v) => git_config_set(git, &dir, "https.proxy", v).ok(),
            None => {
                git_config_unset(git, &dir, "https.proxy");
                None
            }
        };
    };

    let apply = || -> AppResult<()> {
        git_config_set(&git, &dir, "user.name", name)?;
        git_config_set(&git, &dir, "user.email", email)?;
        match &proxy {
            Some(p) => {
                git_config_set(&git, &dir, "http.proxy", p)?;
                git_config_set(&git, &dir, "https.proxy", p)?;
            }
            None => {
                git_config_unset(&git, &dir, "http.proxy");
                git_config_unset(&git, &dir, "https.proxy");
            }
        }
        // 回读校验
        let verify_name = git_config_get(&git, &dir, "user.name");
        let verify_email = git_config_get(&git, &dir, "user.email");
        if verify_name.as_deref() != Some(name) {
            return Err(err("INIT_FAILED", "写入 user.name 后校验不一致"));
        }
        if verify_email.as_deref() != Some(email) {
            return Err(err("INIT_FAILED", "写入 user.email 后校验不一致"));
        }
        Ok(())
    };

    if let Err(failure) = apply() {
        rollback(&git);
        items[index].init_status = "failed".into();
        items[index].last_error = Some(failure.clone());
        let _ = save_history(&app, &items);
        return Err(failure);
    }

    items[index].init_status = "initialized".into();
    items[index].init_config = Some(InitConfig {
        user_name: name.to_string(),
        user_email: email.to_string(),
        proxy: proxy.clone(),
    });
    items[index].initialized_at = Some(now_ms());
    items[index].last_error = None;
    items[index].path_exists = true;
    let record = items[index].clone();
    save_history(&app, &items)?;
    Ok(record)
}

// ---------------------------------------------------------------------------
// 杂项
// ---------------------------------------------------------------------------

#[tauri::command]
fn reveal_path(path: String) -> AppResult<()> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(err("INVALID_PATH", "路径不存在"));
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer.exe");
        cmd.arg(if target.is_dir() {
            target.clone()
        } else {
            target.parent().unwrap_or(&target).to_path_buf()
        });
        let _ = cmd.spawn();
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open").arg(&target).spawn();
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = Command::new("xdg-open").arg(&target).spawn();
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err(err("UNKNOWN", "当前平台不支持打开目录"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_log::Builder::default().build())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            check_git_env,
            inspect_target,
            clone_repo,
            cancel_clone,
            list_history,
            delete_history,
            list_proxies,
            save_proxy,
            delete_proxy,
            list_identities,
            save_identity,
            delete_identity,
            apply_git_init,
            reveal_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
