# Git 项目拉取与初始化工具 — 需求分析与实现范围

> 阶段：需求与方案规划（暂不含代码实现）
> 技术栈：Tauri 2.0（Rust）+ React 18 + TypeScript + Vite，UI 采用 shadcn/ui
> 日期：2026-12-02

---

## 0. 方案概览与技术选型

### 0.1 定位

一款桌面工具：填写仓库地址（可选网络代理）→ 选择本地目录 → 拉取代码 → 写入历史记录 → 对单个项目配置 Git 用户名/邮箱/代理并执行"初始化"。启动时强依赖 Git 环境：未安装 Git 只展示引导提示，不开放任何功能。

### 0.2 技术选型与权衡

| 决策点 | 选择 | 备选 | 权衡理由 |
|---|---|---|---|
| Git 操作方式 | 调用系统 `git` CLI（Rust `std::process::Command`） | libgit2/git2-rs、侧车二进制 | 本应用已强制要求用户安装 Git，CLI 天然可用；完整兼容 credential manager、ssh-agent、用户既有 git 配置；clone 进度可从 stderr 解析。libgit2 认证体验差、与用户配置不一致，放弃 |
| 前端 UI | shadcn/ui（Radix + Tailwind，组件源码内置） | Ant Design、MUI、纯 Radix | 表单/对话框/表格/Toast 齐全、可裁剪、无运行时依赖包袱；与 Tailwind 主题统一 |
| 状态管理 | Zustand（多 slice）+ Tauri Event 推进度 | Redux Toolkit、React Query | 长任务进程流（clone 进度/取消）是事件驱动而非请求缓存语义，React Query 不贴合；Redux 样板过重 |
| 历史持久化 | `tauri-plugin-store`（JSON 文件，app config 目录） | SQLite（tauri-plugin-sql） | 记录量小（几十~几百条），JSON 可读可备份，MVP 足够；结构预留 `version` 字段便于迁移升级 |
| 类型一致性 | Rust 端 serde 结构体 + `ts-rs`/`specta` 生成 TS 类型 | 手写双份类型 | 前后端契约单一来源，避免漂移 |
| 目录选择 | `tauri-plugin-dialog` 原生目录选择器 | 自绘文件树 | 原生体验、免维护 |
| 长任务生命周期 | Rust 侧持有 `Child` 句柄（`Mutex<HashMap<TaskId, Child>>`），支持取消/退出清理 | — | 防孤儿进程、支持用户中断 clone |

### 0.3 总体架构

```
┌─────────────────────────── WebView（React）───────────────────────────┐
│  GitGate 页 │ PullForm │ CloneProgressDialog │ HistoryList │ InitDialog │
│              Zustand slices: env / pull / history / init               │
└──────────────┬─────────────────────────────▲──────────────────────────┘
        invoke │ (Tauri IPC, 命令白名单)       │ emit: clone-progress 等事件
┌──────────────▼─────────────────────────────┴──────────────────────────┐
│                     Rust 命令层（src-tauri）                            │
│  check_git_env │ validate_url/target_dir │ clone_repo │ history CRUD   │
│  apply_git_init（git config --local） │ open_in_explorer │ read_remote  │
└──────────────┬───────────────────────────────────┬────────────────────┘
     std::process（参数白名单，不经 shell）           │ 读写
┌──────────────▼──────────────┐        ┌───────────▼───────────────────┐
│  系统 git CLI（git --version │        │ 持久化：history.json (Store)   │
│  clone --progress / config） │        │ app config 目录，含 version 字段│
└─────────────────────────────┘        └───────────────────────────────┘
```

---

## 1. 核心功能模块及前后端职责边界

### 1.1 功能模块清单

| 模块 | 说明 | 优先级 |
|---|---|---|
| M1 环境门禁（Git 检测） | 启动检测 Git 是否安装；未安装只显示引导页 | P0 |
| M2 仓库拉取 | 输入仓库地址（+ 可选代理）、选择目录、执行 clone、进度展示 | P0 |
| M3 历史记录 | 展示所有已拉取项目，支持打开目录/删除记录/复制地址 | P0 |
| M4 项目初始化 | 按项目配置用户名/邮箱/代理并执行初始化（git config --local） | P0 |
| M4.1 Git 身份配置 | 维护常用 user.name / user.email 列表，支持默认身份；初始化弹窗下拉选择或手动填写 | P0 |
| M5 设置（可选） | 默认存放根目录、全局默认代理、git 路径手动指定 | P2 |

### 1.2 前端职责（React）

- 页面/组件：`GitMissingGate`（全屏引导）、`PullForm`、`CloneProgressDialog`、`HistoryList`/`ProjectCard`、`InitConfigDialog`、`ErrorBanner`/Toast
- 表单校验：URL 格式、邮箱格式、必填项、端口范围；**即时校验 + 后端二次校验**
- 状态机驱动 UI（见 §4）、错误文案展示、进度条渲染
- 不拼接任何 shell 命令，不直接读写文件系统

### 1.3 后端职责（Rust / Tauri Commands）

| Command | 职责 |
|---|---|
| `check_git_env()` | 查找 `git`（PATH + 常见安装路径兜底），返回版本号/路径 |
| `validate_repo_url(url)` | 归一化（去 `.git` 后缀、scp 语法转 ssh://、小写 host）、协议白名单校验 |
| `inspect_target_dir(path)` | 路径规范化、存在性/可写/剩余空间/是否为空目录/是否已是 git 仓库 |
| `clone_repo(req)` | 执行 `git clone --progress`，解析 stderr 节流 emit `clone-progress`；支持 `cancel(task_id)` |
| `list_history()` / `upsert_history()` / `delete_history(id)` | 历史记录 CRUD（JSON Store） |
| `read_repo_remote(path)` | 读取目标仓库 `remote.origin.url`，用于重复校验与记录比对 |
| `apply_git_init(config)` | 对项目目录执行 `git config --local user.name/user.email/http.proxy/https.proxy`，失败可回滚已写项 |
| `open_in_explorer(path)` | 资源管理器/Finder/文件管理器中打开目录 |

安全边界（Tauri 2 capabilities）：
- git 一律通过 `std::process::Command` 直接调用（不经 shell），参数白名单，避免命令注入
- 仅开放 dialog / opener / store 三类插件权限；路径参数后端二次规范化，防路径穿越
- 凭据（若有）不落日志、不落历史文件；URL 中的 `user:pass@` 形式入库前脱敏

---

## 2. 完整交互流程

### 阶段 0：启动自检（Git 门禁）

1. 应用启动 → `check_git_env()`（PATH 查找；Windows 兜底 `Program Files\Git\cmd\git.exe` 等常见路径，规避 GUI 进程 PATH 缺失问题）
2. **未安装**：页面只显示引导卡片——"未检测到 Git" + 说明 + 按钮「前往 Git 官网下载」（opener 打开 `https://git-scm.com/downloads`）+「已安装完成，重新检测」。**不提供任何其他功能入口，不做自动安装**
3. **已安装**：进入主界面（顶栏显示 git 版本徽标，如 `git 2.47.1`）

### 阶段 1：输入地址 → 选目录 → 拉取

1. 拉取页表单：`仓库地址`（必填）、`网络代理`（可选，默认沿用全局设置或留空）、`本地存放目录`（必填，目录选择器）
2. 前端即时校验（URL/目录非空）→ 提交后后端校验：
   - URL 归一化 + 协议检查（仅 https / ssh）
   - 目录检查：可写、剩余空间告警、非空冲突、重复项目检测（归一化 remote URL 比对历史记录与目标目录 `.git/config`）
3. 重复/冲突 → 冲突对话框（见 §5 策略），用户确认后才继续
4. 确认 → 进入进度弹窗：`clone_repo` 启动，事件流刷新进度（百分比/已传输字节/速率/阶段：Resolving → Receiving → Resolving deltas → Checkout），可「取消」
5. 成功 → `upsert_history` 写入记录（含 clone 时的代理与分支）→ 成功页提供「查看历史」「立即初始化」「打开目录」
6. 失败 → 展示分类错误 + 建议动作 +「重试」（保留表单值）

### 阶段 2：历史记录

- 列表项：项目名、仓库地址、本地路径、拉取时间、初始化状态徽标（未初始化/已初始化/初始化失败）
- 操作：打开目录 / 初始化 / 复制地址 / 删除记录（仅删记录，不删本地文件；二次确认）

### 阶段 3：项目初始化

1. 从历史项点「初始化」→ 对话框：`Git 用户名`、`Git 邮箱`、`代理链接`（预填：全局 git config 读取值或上次初始化值）
2. 校验（必填、邮箱格式、代理格式）→ `apply_git_init`：
   - `git config --local user.name`、`user.email`
   - 若填代理：`http.proxy` / `https.proxy`（清空则 `--unset`）
   - 执行前确认目标目录确为 git 仓库（读 `.git`）
3. 成功 → 记录 `initializedAt` + 配置快照 → 徽标变"已初始化"
4. 失败 → 展示原因（目录非仓库/写入失败/部分失败已回滚）+ 重试

### 主流程状态流（文字图）

```
拉取: idle → validating → cloning(进度, 可取消) → success → (写历史) done
                              ↘ failed(分类错误) → 重试回 validating
初始化: idle → editing → applying → applied(更新记录) 
                              ↘ failed → 重试回 editing
环境: checking → missing(引导页 ⇄ 重新检测) / ready
```

---

## 3. 关键数据结构 / 类型设计

```ts
/** 网络代理（用于 git 网络操作与 per-project config） */
interface ProxyConfig {
  kind: "http" | "https" | "socks5";
  host: string;          // 如 127.0.0.1
  port: number;          // 1-65535
}

/** 拉取请求 */
interface PullRequest {
  repoUrl: string;       // 仓库地址（Git remote URL）
  targetDir: string;     // 本地存放目录（绝对路径，Rust 侧规范化）
  branch?: string;       // 可选分支，默认远端 HEAD
  depth?: number;        // 可选浅克隆深度
  proxy?: ProxyConfig;   // 可选网络代理
}

/** 项目初始化配置（写入 git config --local） */
interface GitInitConfig {
  userName: string;
  userEmail: string;
  proxy?: ProxyConfig;   // 代理链接 → http.proxy / https.proxy；不填=不写入
}

/** 历史记录 */
interface ProjectRecord {
  id: string;                    // uuid
  repoUrl: string;               // 归一化后 URL（入库前脱敏）
  repoName: string;              // 从 URL 解析的仓库名
  localPath: string;
  clonedAt: string;              // ISO 8601
  clonedBranch?: string;
  initStatus: "uninitialized" | "initialized" | "failed";
  initConfig?: GitInitConfig;
  initializedAt?: string;
  lastError?: AppErrorInfo;
}

/** Git 环境检测结果 */
interface GitEnvStatus {
  installed: boolean;
  version?: string;      // 如 "2.47.1.windows.1"
  gitPath?: string;
}

/** 统一错误 */
type ErrorCode =
  | "GIT_NOT_FOUND" | "INVALID_URL" | "UNSUPPORTED_PROTOCOL"
  | "INVALID_PATH" | "DIR_NOT_EMPTY" | "DUPLICATE_PROJECT"
  | "AUTH_FAILED" | "NETWORK_ERROR" | "PROXY_ERROR" | "TIMEOUT"
  | "CLONE_FAILED" | "INIT_FAILED" | "DISK_FULL" | "IO_ERROR" | "CANCELLED" | "UNKNOWN";

interface AppErrorInfo {
  code: ErrorCode;
  message: string;       // 用户可读文案（中文）
  detail?: string;       // 技术细节（stderr 摘录），可折叠展示
}

/** clone 进度事件（Rust → 前端） */
interface CloneProgress {
  taskId: string;
  phase: "resolving" | "receiving" | "deltas" | "checkout" | "done";
  percent?: number;      // 0-100，仓库总量未知时可能缺失
  received?: string;     // 已传输字节（格式化）
  rate?: string;         // 速率
}
```

持久化 Schema（`history.json`，tauri-plugin-store）：

```json
{
  "version": 1,
  "settings": { "defaultTargetDir": null, "defaultProxy": null },
  "projects": [ /* ProjectRecord[]，按 clonedAt 倒序 */ ]
}
```

URL 归一化规则（去重比对用）：
1. trim、去尾部 `/` 与 `.git`
2. scp 形式 `git@host:owner/repo` → `ssh://git@host/owner/repo`
3. host 小写；比对键 = `host + "/" + owner/repo`（使 https 与 ssh 两种形式识别为同一仓库）
4. 入库前剥离 URL 内嵌凭据（`user:pass@` → 脱敏存储）

---

## 4. 状态管理方案与主要状态流转

### 4.1 选型

**Zustand 单 store + 4 个 slice**，异步进程进度走 Tauri Event（`listen("clone-progress")`）。不用 React Query（语义是请求缓存，不覆盖"进程流 + 取消"），不用 Redux（样板多，收益低）。

### 4.2 Store 切片

| Slice | 状态 | 主要动作 |
|---|---|---|
| `envSlice` | `status: "checking" \| "missing" \| "ready"`；gitVersion | `checkEnv()`、`recheck()` |
| `pullSlice` | `phase: "idle" \| "validating" \| "cloning" \| "success" \| "failed"`；form 值；progress；error | `submit()`、`cancel()`、`reset()` |
| `historySlice` | `records[]`；`loading`；`selectedId` | `load()`、`remove()`、`refreshOne()` |
| `initSlice` | `targetRecord`；form 值；`phase: "editing" \| "applying" \| "applied" \| "failed"`；error | `open()`、`submit()`、`close()` |

### 4.3 关键流转与并发约束

- `pull.phase === "cloning"` 时禁止重复提交与关闭窗口前弹确认（退出即 kill 子进程）
- clone 任务以 `taskId` 关联事件，事件到达后按 taskId 归属写入 `progress`（防止旧任务事件串台）
- `apply_git_init` 为短事务，执行期间禁用对话框提交按钮
- 历史写入成功后再切 `pull.phase = "success"`，保证"记录必达"
- 环境 `missing` 时全局路由守卫拦截其他页面（仅引导页可渲染）

---

## 5. 错误处理点

| # | 类别 | 触发场景 | 检测层 | 处理策略 |
|---|---|---|---|---|
| 1 | Git 未安装 | 启动检测失败 / PATH 与兜底路径均无 git | 后端 `check_git_env` | 全屏引导页：官网下载按钮 + 重新检测；不开放功能 |
| 2 | 地址无效 | URL 解析失败、空值、含空格 | 前端即时 + 后端二次 | 内联报错 + 支持格式示例（https/ssh 两种写法） |
| 3 | 协议不支持 | `git://`、`ftp://`、本地路径等 | 后端校验 | 明确提示仅支持 https / ssh |
| 4 | 认证失败 | 私有仓库 403/401、SSH key 拒绝（解析 stderr 中 `Authentication failed`/`Permission denied`） | 后端 stderr 解析 → `AUTH_FAILED` | 提示配置系统凭据管理器（Windows GCM）或 ssh-agent；说明 GUI 下不支持交互式输密码；不存储口令 |
| 5 | 网络/超时 | DNS 失败、连接超时、被墙、中途断流 | 后端按退出码/stderr 分类 | 区分 DNS/超时/断流文案；建议配置代理；提供重试 |
| 6 | 代理错误 | 格式非法、端口越界、代理不可达；SSH 仓库配 http.proxy 无效 | 前端格式校验 + 后端可选 `test_proxy` | 格式即时提示；SSH 场景提示代理仅对 https 生效（除非配 `core.sshCommand`/ProxyCommand，本期不支持） |
| 7 | 路径错误 | 目录不存在/无写权限/网络盘/超长路径（Win MAX_PATH）/非 ASCII/跨平台分隔符混用 | 后端 `inspect_target_dir` | Rust `PathBuf` 统一处理，前端只展示不做拼接；Windows 长路径用 `\\?\` 前缀；错误文案给出具体路径与原因 |
| 8 | 重复项目 | 同 remote URL 已有记录；目标目录非空；目录名冲突 | 后端比对（归一化 URL + 目录扫描） | 默认阻止并弹冲突框，可选：换目录重试 / 允许再次克隆到新目录 / （可选开关）自动改名 `repo-2`。同 URL 不同目录是否允许重复拉取 → 待确认（§6） |
| 9 | 磁盘空间 | 目标盘剩余 < 阈值（如 1GB） | 后端检查 | 拉取前警告（可继续/取消）；clone 中 `No space left` 归为 `DISK_FULL` |
| 10 | 初始化失败 | 目录非 git 仓库、config 只读、代理写入失败 | 后端 `apply_git_init` | 按 key 顺序写入并记录已写项，失败即回滚（unset 已写值）→ `INIT_FAILED` + 详情；支持重试 |
| 11 | 进程异常 | 大仓库超时、用户取消、应用退出 | Rust 子进程管理 | 可配置超时（默认不限，仅进度停滞告警）；取消/退出统一 kill 子进程树；`CANCELLED` 状态不写历史 |
| 12 | 历史损坏 | history.json 解析失败 | 后端加载时 | 备份坏文件为 `.bak`，以空库启动并提示 |

日志原则：文件日志（tauri-plugin-log）记录错误码与 stderr 摘录；**凭据、代理账密、URL 内嵌密码一律脱敏**。用户文案原则：说人话 + 可执行建议（如"请在 Windows 上安装 Git Credential Manager 或先在终端 git clone 一次以缓存凭据"）。

---

## 6. 实现前需确认的细节

### 6.1 术语定义（最关键，直接影响输入表单与命令实现）

| 术语 | 我的默认理解 | 需用户确认 |
|---|---|---|
| 仓库地址 | Git remote URL（clone 源），支持 `https://host/owner/repo.git`、`git@host:owner/repo.git`、`ssh://git@host/owner/repo` | 是否还要 `git://` 与本地路径克隆？ |
| 代理地址（拉取阶段） | **解释 A（默认）**：网络代理，如 `127.0.0.1:7897`（http/https/socks5），透传给 git 网络操作 | 还是 **解释 B**：镜像加速前缀（如 ghproxy 的 `https://mirror/https://github.com/...` URL 重写）？或两者都要？ |
| 代理链接（初始化阶段） | 同解释 A，写入该项目 `git config --local http.proxy/https.proxy` | 与拉取阶段的"代理地址"是否同一概念？是否需要"全局默认代理 + 项目级覆盖"两层？ |

> 注：若实际指解释 B（镜像前缀），则实现变为 URL 重写层（仅对 https 生效），与网络代理是两套机制，表单与错误处理都会不同——此项务必先定。

### 6.2 支持的 Git 协议

- 建议：**https + ssh**（覆盖 GitHub/GitLab/Gitee/自建）；`git://` 无认证、已过时，建议明确不支持
- ssh 的 scp 形式与 `ssh://` 形式都要支持（§3 归一化规则）

### 6.3 私有仓库认证

- MVP 建议：**完全依赖系统凭据体系**——HTTPS 走 credential helper（Windows: Git Credential Manager；macOS: osxkeychain；Linux: libsecret/缓存），SSH 走 ssh-agent/默认密钥
- 风险：GUI 进程无 TTY，交互式输入用户名/密码/passphrase 不可行；SSH 密钥若设了 passphrase 且无 ssh-agent 会失败
- 备选（待确认是否要做）：应用内 PAT 输入框 + OS keyring（tauri-plugin-stronghold/keyring）加密存储，clone 时注入临时认证（`credential.helper` 或 URL 注入，后者有泄露风险需谨慎）

### 6.4 "初始化"命令范围

- 默认理解（本项目已 clone 完成，**不是 `git init`**）：仅写入 `git config --local`：
  `user.name`、`user.email`、`http.proxy`、`https.proxy`
- 待确认是否追加：`init.defaultBranch` 设置、`core.autocrlf`、写 `.gitignore` 模板、安装项目依赖（npm/pnpm install）、设置 remote 上游、`git init`（若目标是空目录场景）
- 建议：MVP 严格限定为"三项 config 写入 + 代理"，其余进后续迭代

### 6.5 历史持久化方式

- MVP：JSON 文件（tauri-plugin-store，位于 app config 目录），带 `version` 便于迁移
- 待确认：是否需要多工作区/多 profile、导出导入、按关键词搜索历史（量大再升 SQLite）

### 6.6 跨平台与路径兼容

- 目标平台优先级：**Windows 优先**（当前开发机），macOS / Linux 是否同步支持？
- 路径要求：Rust `PathBuf` 统一处理；Windows 盘符/UNC（`\\server\share`）/长路径（`\\?\` 前缀或 longPathAware）/非 ASCII 与空格路径（不经 shell、按 OsString 传参）；macOS/Linux 大小写敏感差异在重复检测中的归一化
- 各平台"打开目录"：Windows `explorer`、macOS `open`、Linux `xdg-open`

### 6.7 其他产品细节

- clone 参数范围：是否需要指定分支/浅克隆 depth/`--recursive` 子模块/LFS？（MVP 建议仅默认全量 clone + 可选分支）
- 拉取成功后自动打开目录还是手动？
- 界面语言（默认中文）、深浅色主题（shadcn/ui 原生支持，建议两者都做）
- 重复项目策略默认值：同 URL 是否允许拉到不同目录（默认建议允许，但历史中同 URL 记录合并展示）

---

## 7. MVP 非目标（Out of Scope）

- 不做 push/commit/分支管理/冲突解决等完整 Git GUI
- 不做账号体系、云同步、多人协作
- 不做自动安装 Git（只引导官网下载，按需求）
- 不做依赖自动安装（npm install 等）
- 不做镜像站/加速源管理（若 §6.1 确认为解释 B 才纳入）
- 不做仓库浏览/代码查看

---

## 8. 下一步清单

**必须做（实现前）**
1. 确认 §6.1 术语（代理地址 = 网络代理还是镜像前缀）——影响表单、命令与错误处理设计
2. 确认 §6.2 协议范围、§6.3 认证方案、§6.4 初始化命令范围
3. 搭建 Tauri 2 + React + TS + shadcn/ui 脚手架，配置 capabilities 与插件（dialog/opener/store/log）
4. 实现 M1 Git 门禁（check_git_env + 引导页），在 Windows 上验证 GUI 进程 PATH 兜底

**建议做（首迭代内）**
5. clone 进度事件与取消机制（子进程管理）
6. 历史 JSON 存储 + 重复项目冲突对话框
7. 错误分类映射表落到统一 `AppErrorInfo`，文案先行评审

**可延后**
8. keyring 凭据管理、浅克隆/子模块、SQLite 升级、设置页、macOS/Linux 适配打磨
