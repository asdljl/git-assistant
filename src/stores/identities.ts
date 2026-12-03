import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { AppErrorInfo, IdentityEntry, IdentityInput } from "@/types";

interface IdentityState {
  items: IdentityEntry[];
  loading: boolean;
  error: AppErrorInfo | null;
  /** 最近一次保存成功的条目 id，用于列表高亮 */
  lastSavedId: string | null;

  load: () => Promise<void>;
  save: (input: IdentityInput) => Promise<AppErrorInfo | null>;
  remove: (id: string) => Promise<AppErrorInfo | null>;
  clearError: () => void;
  byId: (id: string) => IdentityEntry | undefined;
  /** 默认身份，没有则取第一条 */
  fallback: () => IdentityEntry | undefined;
}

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

export const useIdentityStore = create<IdentityState>((set, get) => ({
  items: [],
  loading: false,
  error: null,
  lastSavedId: null,

  load: async () => {
    set({ loading: true });
    try {
      const items = await invoke<IdentityEntry[]>("list_identities");
      set({ items, loading: false, error: null });
    } catch (e) {
      set({ loading: false, error: normalizeError(e) });
    }
  },

  save: async (input) => {
    try {
      const items = await invoke<IdentityEntry[]>("save_identity", { input });
      const byId = input.id ? items.find((item) => item.id === input.id) : undefined;
      const newest = items.reduce<IdentityEntry | null>(
        (acc, item) => (!acc || item.createdAt >= acc.createdAt ? item : acc),
        null,
      );
      set({ items, error: null, lastSavedId: (byId ?? newest)?.id ?? null });
      return null;
    } catch (e) {
      const info = normalizeError(e);
      set({ error: info });
      return info;
    }
  },

  remove: async (id) => {
    try {
      const items = await invoke<IdentityEntry[]>("delete_identity", { id });
      set({ items, error: null });
      return null;
    } catch (e) {
      const info = normalizeError(e);
      set({ error: info });
      return info;
    }
  },

  clearError: () => set({ error: null }),

  byId: (id) => get().items.find((item) => item.id === id),

  fallback: () => {
    const { items } = get();
    return items.find((item) => item.isDefault) ?? items[0];
  },
}));
