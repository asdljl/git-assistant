import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useHistoryStore } from "@/stores/history";
import { useProxyStore } from "@/stores/proxies";
import type {
  AppErrorInfo,
  CloneProgress,
  ProjectRecord,
  TargetPreview,
} from "@/types";

export type PullPhase = "idle" | "validating" | "cloning" | "success" | "failed";

interface PullForm {
  repoUrl: string;
  parentDir: string;
  /** 选中的代理配置 id，空串表示不使用代理 */
  proxyId: string;
}

interface PullState {
  phase: PullPhase;
  form: PullForm;
  preview: TargetPreview | null;
  previewError: string | null;
  stage: CloneProgress["phase"] | null;
  percent: number | null;
  rate: string | null;
  log: string[];
  error: AppErrorInfo | null;
  lastRecord: ProjectRecord | null;

  setField: <K extends keyof PullForm>(field: K, value: PullForm[K]) => void;
  pickDir: () => Promise<void>;
  refreshPreview: () => Promise<void>;
  submit: () => Promise<void>;
  cancel: () => Promise<void>;
  reset: () => void;
}

const initialForm: PullForm = { repoUrl: "", parentDir: "", proxyId: "" };

function normalizeError(raw: unknown): AppErrorInfo {
  if (raw && typeof raw === "object" && "message" in raw) {
    const info = raw as AppErrorInfo;
    return {
      code: info.code ?? "UNKNOWN",
      message: info.message,
      detail: info.detail ?? null,
    };
  }
  return { code: "UNKNOWN", message: String(raw ?? "未知错误") };
}

export const usePullStore = create<PullState>((set, get) => ({
  phase: "idle",
  form: initialForm,
  preview: null,
  previewError: null,
  stage: null,
  percent: null,
  rate: null,
  log: [],
  error: null,
  lastRecord: null,

  setField: (field, value) => {
    set((s) => ({ form: { ...s.form, [field]: value } }));
    if (field === "repoUrl" || field === "parentDir") {
      void get().refreshPreview();
    }
  },

  pickDir: async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      title: "选择仓库存放目录",
    });
    if (typeof picked === "string" && picked) {
      set((s) => ({ form: { ...s.form, parentDir: picked } }));
      void get().refreshPreview();
    }
  },

  refreshPreview: async () => {
    const { form } = get();
    if (!form.repoUrl.trim() || !form.parentDir.trim()) {
      set({ preview: null, previewError: null });
      return;
    }
    try {
      const preview = await invoke<TargetPreview>("inspect_target", {
        repoUrl: form.repoUrl.trim(),
        parentDir: form.parentDir.trim(),
      });
      set({ preview, previewError: null });
    } catch (e) {
      const info = normalizeError(e);
      set({ preview: null, previewError: info.message });
    }
  },

  submit: async () => {
    const { form, phase } = get();
    if (phase === "cloning" || phase === "validating") return;
    if (!form.repoUrl.trim()) {
      set({
        phase: "failed",
        error: { code: "INVALID_URL", message: "请先填写仓库地址" },
      });
      return;
    }
    if (!form.parentDir.trim()) {
      set({
        phase: "failed",
        error: { code: "INVALID_PATH", message: "请先选择本地存放目录" },
      });
      return;
    }

    set({
      phase: "validating",
      error: null,
      log: [],
      percent: null,
      rate: null,
      stage: null,
      lastRecord: null,
    });

    let unlisten: UnlistenFn | undefined;
    try {
      unlisten = await listen<CloneProgress>("clone-progress", (event) => {
        const p = event.payload;
        set((s) => ({
          phase: s.phase === "validating" ? "cloning" : s.phase,
          stage: p.phase,
          percent: p.percent ?? s.percent,
          rate: p.rate ?? s.rate,
          log: [...s.log, p.line].slice(-300),
        }));
      });

      const record = await invoke<ProjectRecord>("clone_repo", {
        req: {
          repoUrl: form.repoUrl.trim(),
          parentDir: form.parentDir.trim(),
          proxy: form.proxyId
            ? (useProxyStore.getState().byId(form.proxyId)?.url ?? null)
            : null,
          branch: null,
          depth: null,
        },
      });

      set({
        phase: "success",
        percent: 100,
        stage: "done",
        lastRecord: record,
      });
      useHistoryStore.getState().upsert(record);
      void useHistoryStore.getState().load();
    } catch (e) {
      const info = normalizeError(e);
      set({
        phase: info.code === "CANCELLED" ? "idle" : "failed",
        error: info.code === "CANCELLED" ? null : info,
      });
    } finally {
      unlisten?.();
    }
  },

  cancel: async () => {
    try {
      await invoke("cancel_clone");
      set((s) => ({ log: [...s.log, "正在取消…"] }));
    } catch {
      // 忽略：可能任务已结束
    }
  },

  reset: () =>
    set({
      phase: "idle",
      log: [],
      percent: null,
      rate: null,
      stage: null,
      error: null,
      lastRecord: null,
      previewError: null,
    }),
}));
