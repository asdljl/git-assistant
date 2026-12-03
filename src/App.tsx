import { useEffect } from "react";
import { Cable, FolderDown, History as HistoryIcon, UserRound } from "lucide-react";
import { TitleBar } from "@/components/TitleBar";
import { CheckingScreen, GitGate } from "@/components/GitGate";
import { PullPanel } from "@/components/PullPanel";
import { HistoryPanel } from "@/components/HistoryPanel";
import { ProxyPanel } from "@/components/ProxyPanel";
import { IdentitiesPanel } from "@/components/IdentitiesPanel";
import { InitDialog } from "@/components/InitDialog";
import { useEnvStore } from "@/stores/env";
import { useHistoryStore } from "@/stores/history";
import { useIdentityStore } from "@/stores/identities";
import { useProxyStore } from "@/stores/proxies";
import { usePullStore } from "@/stores/pull";
import { useUiStore } from "@/stores/ui";
import { cn } from "@/lib/utils";
import chestArt from "@/assets/art/chest.png";

function StatusBar() {
  const phase = usePullStore((s) => s.phase);
  const percent = usePullStore((s) => s.percent);
  const error = usePullStore((s) => s.error);
  const total = useHistoryStore((s) => s.records.length);
  const git = useEnvStore((s) => s.git);

  let text = "就绪，等待拉取仓库";
  let tone = "text-ink-soft";
  if (phase === "cloning" || phase === "validating") {
    text = `正在拉取… ${percent ?? 0}%`;
    tone = "text-moss";
  } else if (phase === "success") {
    text = "上次拉取已完成";
    tone = "text-moss";
  } else if (phase === "failed" && error) {
    text = error.message;
    tone = "text-danger";
  }

  return (
    <footer className="flex h-[24px] shrink-0 items-center justify-between border-t-[3px] border-ink bg-paper-2/80 px-2 text-[9px]">
      <span className={cn("truncate", tone)}>◆ {text}</span>
      <span className="shrink-0 text-ink-soft">
        git {git?.version ?? "—"} · 历史 {total} 项
      </span>
    </footer>
  );
}

function Shell() {
  const tab = useUiStore((s) => s.tab);
  const setTab = useUiStore((s) => s.setTab);
  const total = useHistoryStore((s) => s.records.length);
  const proxyCount = useProxyStore((s) => s.items.length);
  const identityCount = useIdentityStore((s) => s.items.length);

  const navItems = [
    { key: "pull" as const, label: "拉取仓库", icon: FolderDown, badge: 0 },
    { key: "history" as const, label: "历史记录", icon: HistoryIcon, badge: total },
    { key: "identity" as const, label: "Git 身份", icon: UserRound, badge: identityCount },
    { key: "proxy" as const, label: "代理配置", icon: Cable, badge: proxyCount },
  ];

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex min-h-0 flex-1">
        <nav className="flex w-[126px] shrink-0 flex-col border-r-[3px] border-ink bg-paper-2/55 p-1.5">
          {navItems.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cn(
                  "mb-1 flex items-center gap-1.5 border-2 px-1.5 py-1.5 text-left text-[11px]",
                  active
                    ? "border-ink bg-leaf text-[#23301c] shadow-[2px_2px_0_0_var(--ink)]"
                    : "border-transparent text-ink-soft hover:border-ink/25 hover:bg-card",
                )}
              >
                <item.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge > 0 && (
                  <span className="border border-ink/40 px-1 text-[9px] leading-[1.4]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="px-inset mt-1 p-1.5 text-[9px] leading-[1.55] text-ink-soft">
            初始化只写入
            <br />
            <span className="text-ink">git config --local</span>
            <br />
            不改动全局配置
          </div>

          <div className="dither mt-1.5 flex min-h-[96px] flex-1 flex-col items-center justify-center overflow-hidden border-2 border-ink">
            <img
              src={chestArt}
              alt=""
              className="pixelated px-bob h-[88px] w-[88px] max-w-none"
            />
            <div className="mt-1 text-[9px] text-ink-soft">宝箱 · 仓库</div>
          </div>
        </nav>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col p-2.5">
          {tab === "pull" ? (
            <PullPanel />
          ) : tab === "history" ? (
            <HistoryPanel onGoPull={() => setTab("pull")} />
          ) : tab === "identity" ? (
            <IdentitiesPanel />
          ) : (
            <ProxyPanel />
          )}
        </main>
      </div>

      <StatusBar />
      <InitDialog />
    </div>
  );
}

function App() {
  const status = useEnvStore((s) => s.status);
  const checkEnv = useEnvStore((s) => s.checkEnv);
  const loadHistory = useHistoryStore((s) => s.load);
  const loadProxies = useProxyStore((s) => s.load);
  const loadIdentities = useIdentityStore((s) => s.load);

  useEffect(() => {
    void checkEnv();
  }, [checkEnv]);

  useEffect(() => {
    if (status === "ready") {
      void loadHistory();
      void loadProxies();
      void loadIdentities();
    }
  }, [status, loadHistory, loadProxies, loadIdentities]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden border-[3px] border-ink bg-paper">
      <TitleBar />
      <div className="min-h-0 flex-1 overflow-hidden">
        {status === "checking" ? (
          <CheckingScreen />
        ) : status === "missing" ? (
          <GitGate />
        ) : (
          <Shell />
        )}
      </div>
    </div>
  );
}

export default App;
