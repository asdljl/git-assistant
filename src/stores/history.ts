import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { ProjectRecord } from "@/types";

interface HistoryState {
  records: ProjectRecord[];
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  upsert: (record: ProjectRecord) => void;
  remove: (id: string) => Promise<void>;
}

export const useHistoryStore = create<HistoryState>((set) => ({
  records: [],
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const records = await invoke<ProjectRecord[]>("list_history");
      set({ records, loading: false });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  upsert: (record) =>
    set((s) => ({
      records: [record, ...s.records.filter((item) => item.id !== record.id)],
    })),

  remove: async (id) => {
    const records = await invoke<ProjectRecord[]>("delete_history", { id });
    set({ records });
  },
}));
