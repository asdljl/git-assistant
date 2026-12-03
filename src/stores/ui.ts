import { create } from "zustand";

export type Tab = "pull" | "history" | "identity" | "proxy";

interface UiState {
  tab: Tab;
  setTab: (tab: Tab) => void;
}

export const useUiStore = create<UiState>((set) => ({
  tab: "pull",
  setTab: (tab) => set({ tab }),
}));
