import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, RefreshCw, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useHistoryStore } from "@/stores/history";
import { useInitStore } from "@/stores/init";
import { formatTime, ellipsisPath } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InitStatus, ProjectRecord } from "@/types";
import chestArt from "@/assets/art/chest.png";
import heroArt from "@/assets/art/hero.jpg";

const statusMeta: Record<InitStatus, { label: string; className: string }> = {
  uninitialized: { label: "未初始化", className: "bg-paper-3 text-ink" },
  initialized: { label: "已初始化", className: "bg-leaf text-[#23301c]" },
  failed: { label: "初始化失败", className: "bg-danger text-[#fdfaf1]" },
};

function StatusChip({ status }: { status: InitStatus }) {
  const meta = statusMeta[status] ?? statusMeta.uninitialized;
  return (
    <span
      className={cn(
        "shrink-0 border-2 border-ink px-1 py-[1px] text-[10px] leading-[1.3]",
        meta.className,
      )}
    >
      {meta.label}
    </span>
  );
}

function HistoryRow({
  record,
  onInit,
  onDelete,
}: {
  record: ProjectRecord;
  onInit: (r: ProjectRecord) => void;
  onDelete: (r: ProjectRecord) => void;
}) {
  const [revealError, setRevealError] = useState<string | null>(null);

  return (
    <li className="px-frame-flat group relative p-2">
      <div className="flex items-start gap-2">
        <span
          className={cn(
            "mt-[3px] h-3 w-3 shrink-0 border-2 border-ink",
            record.pathExists ? "bg-leaf" : "bg-danger",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[12px]">{record.repoName}</span>
            <StatusChip status={record.initStatus} />
            {!record.pathExists && (
              <span className="shrink-0 text-[10px] text-danger">目录丢失</span>
            )}
          </div>
          <div className="truncate text-[10px] text-ink-soft">
            {ellipsisPath(record.localPath, 62)}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-ink-soft/80">
            <span>{formatTime(record.clonedAt)}</span>
            {record.initConfig?.userName && (
              <span className="truncate">· {record.initConfig.userName}</span>
            )}
          </div>
          {revealError && <div className="text-[10px] text-danger">{revealError}</div>}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" onClick={() => onInit(record)}>
            <Wand2 className="h-3 w-3" />
            初始化
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="打开所在目录"
            onClick={async () => {
              try {
                await invoke("reveal_path", { path: record.localPath });
                setRevealError(null);
              } catch (e) {
                const message =
                  e && typeof e === "object" && "message" in e
                    ? String((e as { message: unknown }).message)
                    : "打开目录失败";
                setRevealError(message);
              }
            }}
          >
            <FolderOpen className="h-3 w-3" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="删除记录（不删除文件）"
            onClick={() => onDelete(record)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>
    </li>
  );
}

export function HistoryPanel({ onGoPull }: { onGoPull?: () => void }) {
  const records = useHistoryStore((s) => s.records);
  const loading = useHistoryStore((s) => s.loading);
  const load = useHistoryStore((s) => s.load);
  const remove = useHistoryStore((s) => s.remove);
  const openInit = useInitStore((s) => s.open);
  const [pendingDelete, setPendingDelete] = useState<ProjectRecord | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const initialized = records.filter((r) => r.initStatus === "initialized").length;

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[13px]">历史记录</h2>
          <span className="text-[10px] text-ink-soft">
            共 {records.length} 个 · 已初始化 {initialized} 个
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
          刷新
        </Button>
      </div>

      <div className="px-frame relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {records.length > 0 && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={heroArt}
              alt=""
              className="pixelated h-full w-full object-cover opacity-45"
              style={{ objectPosition: "50% 72%" }}
            />
            <div className="absolute inset-0 bg-paper/25" />
          </div>
        )}

        {records.length === 0 ? (
          <div className="dither relative flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
            <div className="flex h-[120px] w-[120px] items-center justify-center overflow-hidden">
              <img src={chestArt} alt="" className="pixelated h-[152px] w-[152px] max-w-none" />
            </div>
            <span className="text-[13px]">还没有拉取过项目</span>
            <span className="text-[10px] text-ink-soft">
              在「拉取仓库」里填入地址，成功后会出现在这里
            </span>
            {onGoPull && (
              <Button variant="outline" size="sm" onClick={onGoPull}>
                <FolderOpen className="h-3 w-3" />
                去拉取第一个仓库
              </Button>
            )}
          </div>
        ) : (
          <ul className="relative z-10 flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2">
            {records.map((record) => (
              <HistoryRow
                key={record.id}
                record={record}
                onInit={openInit}
                onDelete={setPendingDelete}
              />
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={pendingDelete !== null}
        title="删除历史记录"
        width={360}
        onClose={() => setPendingDelete(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (pendingDelete) {
                  await remove(pendingDelete.id);
                  setPendingDelete(null);
                }
              }}
            >
              删除记录
            </Button>
          </>
        }
      >
        <p className="text-[12px] leading-5">
          仅从历史记录中移除「
          <span className="text-moss">{pendingDelete?.repoName}</span>
          」，<span className="text-danger">不会删除本地已拉取的文件</span>。
        </p>
      </Modal>
    </section>
  );
}
