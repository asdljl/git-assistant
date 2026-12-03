/**
 * 全局类型契约（与 Rust 侧 serde 结构一一对应）
 */

/** 统一错误码 */
export type ErrorCode =
  | "GIT_NOT_FOUND"
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "INVALID_PATH"
  | "DIR_NOT_EMPTY"
  | "DUPLICATE_PROJECT"
  | "AUTH_FAILED"
  | "NETWORK_ERROR"
  | "PROXY_ERROR"
  | "TIMEOUT"
  | "CLONE_FAILED"
  | "INIT_FAILED"
  | "DISK_FULL"
  | "IO_ERROR"
  | "CANCELLED"
  | "UNKNOWN";

/** 统一错误 */
export interface AppErrorInfo {
  code: ErrorCode | string;
  message: string;
  detail?: string | null;
}

/** Git 环境检测结果 */
export interface GitEnvStatus {
  installed: boolean;
  version?: string | null;
  gitPath?: string | null;
}

/** 代理协议 */
export type ProxyProtocol = "http" | "https" | "socks5" | "socks5h";

/** 已保存的代理配置 */
export interface ProxyEntry {
  id: string;
  name: string;
  protocol: ProxyProtocol | string;
  /** 归一化后的完整地址，如 http://127.0.0.1:7897 */
  url: string;
  createdAt: number;
}

/** 新建 / 修改代理的入参 */
export interface ProxyInput {
  /** 为空表示新建 */
  id?: string | null;
  name: string;
  protocol: ProxyProtocol;
  url: string;
}

/** 项目初始化配置（写入 git config --local） */
export interface InitConfig {
  userName: string;
  userEmail: string;
  proxy?: string | null;
}

/** 常用 Git 身份 */
export interface IdentityEntry {
  id: string;
  name: string;
  email: string;
  /** 默认身份：初始化弹窗打开时自动选中 */
  isDefault: boolean;
  createdAt: number;
}

/** 新建 / 修改身份的入参 */
export interface IdentityInput {
  /** 为空表示新建 */
  id?: string | null;
  name: string;
  email: string;
  isDefault: boolean;
}

export type InitStatus = "uninitialized" | "initialized" | "failed";

/** 历史记录 */
export interface ProjectRecord {
  id: string;
  repoUrl: string;
  repoName: string;
  localPath: string;
  /** 毫秒时间戳 */
  clonedAt: number;
  initStatus: InitStatus;
  initConfig?: InitConfig | null;
  initializedAt?: number | null;
  lastError?: AppErrorInfo | null;
  pathExists: boolean;
}

/** 目标目录预览 */
export interface TargetPreview {
  repoName: string;
  finalPath: string;
  exists: boolean;
  nonEmpty: boolean;
  duplicateOf?: string | null;
}

/** clone 进度事件（Rust → 前端） */
export interface CloneProgress {
  taskId: string;
  phase: "starting" | "resolving" | "receiving" | "deltas" | "checkout" | "done";
  percent?: number | null;
  rate?: string | null;
  line: string;
}
