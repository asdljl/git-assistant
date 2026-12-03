import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { useHistoryStore } from "@/stores/history";
import { useIdentityStore } from "@/stores/identities";
import type { AppErrorInfo, ProjectRecord } from "@/types";

export type InitPhase = "idle" | "editing" | "applying" | "applied" | "failed";

export interface InitForm {
  /** 选中的身份 id；null 表示手动填写 */
  identityId: string | null;
  userName: string;
  userEmail: string;
  proxy: string | null;
}

interface InitState {
  target: ProjectRecord | null;
  form: InitForm;
  phase: InitPhase;
  error: AppErrorInfo | null;
  open: (record: ProjectRecord) => void;
  setField: <K extends keyof InitForm>(field: K, value: InitForm[K]) => void;
  /** 从配置页的身份列表里选一个，同时回填用户名与邮箱 */
  selectIdentity: (id: string) => void;
  submit: () => Promise<void>;
  close: () => void;
}

const emptyForm: InitForm = {
  identityId: null,
  userName: "",
  userEmail: "",
  proxy: null,
};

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

/** 初始化弹窗打开时的默认表单：已初始化过的项目回填原配置，否则用默认身份 */
function buildInitialForm(record: ProjectRecord): InitForm {
  const saved = record.initConfig;
  const identities = useIdentityStore.getState();

  if (saved?.userName || saved?.userEmail) {
    const matched = identities.items.find(
      (item) => item.name === saved.userName && item.email === saved.userEmail,
    );
    return {
      identityId: matched?.id ?? null,
      userName: saved.userName ?? "",
      userEmail: saved.userEmail ?? "",
      proxy: saved.proxy ?? null,
    };
  }

  const fallback = identities.fallback();
  return {
    identityId: fallback?.id ?? null,
    userName: fallback?.name ?? "",
    userEmail: fallback?.email ?? "",
    proxy: null,
  };
}

export const useInitStore = create<InitState>((set, get) => ({
  target: null,
  form: emptyForm,
  phase: "idle",
  error: null,

  open: (record) =>
    set({
      target: record,
      form: buildInitialForm(record),
      phase: "editing",
      error: null,
    }),

  setField: (field, value) =>
    set((s) => ({ form: { ...s.form, [field]: value } })),

  selectIdentity: (id) => {
    if (!id) {
      // 切到「手动填写」：清空上次回填的值，避免误用别的身份
      set((s) => ({ form: { ...s.form, identityId: null, userName: "", userEmail: "" } }));
      return;
    }
    const entry = useIdentityStore.getState().byId(id);
    set((s) => ({
      form: {
        ...s.form,
        identityId: id,
        userName: entry?.name ?? s.form.userName,
        userEmail: entry?.email ?? s.form.userEmail,
      },
    }));
  },

  submit: async () => {
    const { target, form } = get();
    if (!target) return;
    if (!form.userName.trim()) {
      set({
        phase: "failed",
        error: { code: "INIT_FAILED", message: "Git 用户名不能为空" },
      });
      return;
    }
    if (!form.userEmail.trim() || !form.userEmail.includes("@")) {
      set({
        phase: "failed",
        error: { code: "INIT_FAILED", message: "Git 邮箱格式不正确" },
      });
      return;
    }

    set({ phase: "applying", error: null });
    try {
      const record = await invoke<ProjectRecord>("apply_git_init", {
        req: {
          id: target.id,
          userName: form.userName.trim(),
          userEmail: form.userEmail.trim(),
          proxy: form.proxy?.trim() || null,
        },
      });
      useHistoryStore.getState().upsert(record);
      set({ target: record, phase: "applied", error: null });
    } catch (e) {
      set({ phase: "failed", error: normalizeError(e) });
      void useHistoryStore.getState().load();
    }
  },

  close: () =>
    set({ target: null, form: emptyForm, phase: "idle", error: null }),
}));
