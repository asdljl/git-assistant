import { useEffect, useRef } from "react";
import {
  Download,
  FolderOpen,
  MapPin,
  Settings2,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PixelSelect } from "@/components/ui/select";
import { usePullStore } from "@/stores/pull";
import { useProxyStore } from "@/stores/proxies";
import { useUiStore } from "@/stores/ui";
import { cn } from "@/lib/utils";
import heroArt from "@/assets/art/hero.jpg";

const stageLabel: Record<string, string> = {
  starting: "准备中",
  resolving: "解析对象",
  receiving: "接收对象",
  deltas: "计算增量",
  checkout: "检出文件",
  done: "完成",
};

function lineClass(line: string) {
  if (/^(fatal|error)/i.test(line) || line.includes("error:")) return "text-danger";
  if (line.startsWith("remote:")) return "text-ink-soft/80";
  return "text-ink";
}

export function PullPanel() {
  const form = usePullStore((s) => s.form);
  const phase = usePullStore((s) => s.phase);
  const preview = usePullStore((s) => s.preview);
  const previewError = usePullStore((s) => s.previewError);
  const stage = usePullStore((s) => s.stage);
  const percent = usePullStore((s) => s.percent);
  const rate = usePullStore((s) => s.rate);
  const log = usePullStore((s) => s.log);
  const error = usePullStore((s) => s.error);
  const setField = usePullStore((s) => s.setField);
  const pickDir = usePullStore((s) => s.pickDir);
  const submit = usePullStore((s) => s.submit);
  const cancel = usePullStore((s) => s.cancel);
  const reset = usePullStore((s) => s.reset);

  const proxies = useProxyStore((s) => s.items);
  const setTab = useUiStore((s) => s.setTab);
  /** 代理可能被删除，悬空 id 视为不使用代理 */
  const proxyValue = proxies.some((p) => p.id === form.proxyId) ? form.proxyId : "";
  const activeProxy = proxies.find((p) => p.id === proxyValue) ?? null;
  const sshRepo = /^(git@|ssh:\/\/)/i.test(form.repoUrl.trim());

  const busy = phase === "cloning" || phase === "validating";
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length]);

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* 表单 */}
      <div className="px-frame p-2.5">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-[13px]">仓库信息</h2>
          <span className="text-[10px] text-ink-soft">支持 https:// 与 git@ SSH 地址</span>
        </div>

        <div className="grid max-w-[900px] grid-cols-2 gap-x-2.5 gap-y-2">
          <div className="col-span-2">
            <label className="px-label mb-0.5 block">仓库地址</label>
            <Input
              value={form.repoUrl}
              onChange={(e) => setField("repoUrl", e.target.value)}
              placeholder="https://github.com/org/repo.git"
              spellCheck={false}
              disabled={busy}
            />
          </div>

          <div>
            <label className="px-label mb-0.5 block">存放目录</label>
            <div className="flex gap-1.5">
              <Input
                value={form.parentDir}
                onChange={(e) => setField("parentDir", e.target.value)}
                placeholder="点击右侧选择，或粘贴路径"
                spellCheck={false}
                disabled={busy}
              />
              <Button variant="outline" size="default" onClick={() => void pickDir()} disabled={busy}>
                <FolderOpen className="h-3.5 w-3.5" />
                选择
              </Button>
            </div>
          </div>

          <div>
            <label className="px-label mb-0.5 block">网络代理（可选）</label>
            <div className="flex gap-1.5">
              <PixelSelect
                className="min-w-0 flex-1"
                value={proxyValue}
                options={[
                  { value: "", label: "不使用代理" },
                  ...proxies.map((proxy) => ({
                    value: proxy.id,
                    label: proxy.name,
                    hint: proxy.protocol,
                  })),
                ]}
                onChange={(value) => setField("proxyId", value)}
                disabled={busy}
                ariaLabel="网络代理"
              />
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={() => setTab("proxy")}
                title="管理代理配置"
                aria-label="管理代理配置"
                disabled={busy}
              >
                <Settings2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <p className="mt-0.5 truncate text-[9px] leading-[1.5] text-ink-soft/85">
              {activeProxy ? (
                sshRepo ? (
                  <span className="text-clay">SSH 仓库不经过 HTTP 代理，拉取时将忽略</span>
                ) : (
                  <>当前：{activeProxy.url}</>
                )
              ) : proxies.length === 0 ? (
                "尚未配置代理，点右侧齿轮添加"
              ) : (
                "直连拉取，不设置 http.proxy"
              )}
            </p>
          </div>
        </div>

        <div className="mt-2 flex max-w-[900px] items-start gap-1 text-[10px] leading-4">
          <MapPin className="mt-[1px] h-3 w-3 shrink-0 text-moss" />
          {preview ? (
            <span className="break-all text-ink-soft">
              将克隆到 <span className="text-ink">{preview.finalPath}</span>
              {preview.nonEmpty && <span className="text-danger">（目录非空）</span>}
              {preview.duplicateOf && <span className="text-danger">（已拉取过）</span>}
            </span>
          ) : (
            <span className={cn("break-all", previewError ? "text-danger" : "text-ink-soft/70")}>
              {previewError ?? "填写地址并选择目录后，这里会显示实际克隆路径"}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <Button onClick={() => void submit()} disabled={busy}>
            <Download className="h-3.5 w-3.5" />
            {busy ? "拉取中…" : "开始拉取"}
          </Button>
          {busy ? (
            <Button variant="outline" onClick={() => void cancel()}>
              <Square className="h-3 w-3" />
              取消
            </Button>
          ) : (
            <Button variant="ghost" onClick={reset}>
              <Trash2 className="h-3.5 w-3.5" />
              清空日志
            </Button>
          )}
          {phase === "success" && (
            <span className="text-[11px] text-moss">✔ 拉取完成，可在「历史记录」中初始化</span>
          )}
        </div>
      </div>

      {/* 终端 / 进度 */}
      <div className="px-frame flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b-2 border-ink bg-paper-2 px-2 py-1">
          <div className="flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5" />
            <span className="text-[11px]">终端</span>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span className={cn(busy && "px-blink")}>
              {busy ? (stage ? stageLabel[stage] ?? stage : "连接中") : phase === "success" ? "已完成" : "空闲"}
            </span>
            {rate && <span className="text-ink-soft">{rate}</span>}
            <span className="w-8 text-right tabular-nums">{percent ?? 0}%</span>
          </div>
        </div>

        <div className="h-2 w-full border-b-2 border-ink bg-paper-2/80">
          <div
            className="h-full bg-moss transition-[width] duration-150"
            style={{ width: `${percent ?? 0}%` }}
          />
        </div>

        <div ref={logRef} className="relative min-h-0 flex-1 overflow-auto px-2 py-1.5">
          {log.length === 0 ? (
            <div className="absolute inset-0">
              <img
                src={heroArt}
                alt=""
                className="pixelated h-full w-full object-cover opacity-70"
                style={{ objectPosition: "50% 58%" }}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-paper/25">
                <span className="border-2 border-ink bg-paper/85 px-2 py-[2px] text-[12px] text-ink">
                  等待开始…
                </span>
                <span className="bg-paper/70 px-1.5 text-[10px] text-ink-soft">
                  粘贴仓库地址 → 选择目录 → 开始拉取
                </span>
              </div>
            </div>
          ) : (
            log.map((line, index) => (
              <div
                key={index}
                className={cn(
                  "whitespace-pre-wrap break-all text-[11px] leading-[1.5]",
                  lineClass(line),
                )}
              >
                {line}
              </div>
            ))
          )}
        </div>

        {error && (
          <div className="border-t-2 border-danger bg-danger/10 px-2 py-1">
            <div className="text-[11px] text-danger">✖ {error.message}</div>
            {error.detail && (
              <div className="mt-0.5 max-h-10 overflow-auto text-[10px] text-danger/75">
                {error.detail}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
