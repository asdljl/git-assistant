import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { GitEnvStatus } from "@/types";

export type EnvStatus = "checking" | "missing" | "ready";

interface EnvState {
  status: EnvStatus;
  git: GitEnvStatus | null;
  checkEnv: () => Promise<void>;
}

export const useEnvStore = create<EnvState>((set) => ({
  status: "checking",
  git: null,
  checkEnv: async () => {
    set({ status: "checking" });
    try {
      const git = await invoke<GitEnvStatus>("check_git_env");
      set({ git, status: git.installed ? "ready" : "missing" });
    } catch {
      set({ git: null, status: "missing" });
    }
  },
}));
