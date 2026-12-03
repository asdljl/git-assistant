import { useEffect, useMemo, useState } from "react";
import { Cable, Check, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PixelSelect } from "@/components/ui/select";
import { useProxyStore } from "@/stores/proxies";
import { cn } from "@/lib/utils";
import type { ProxyEntry, ProxyProtocol } from "@/types";

const PROTOCOLS: { value: ProxyProtocol; label: string; hint: string; note: string }[] = [
  { value: "http", label: "HTTP 代理", hint: "http", note: "最常用，如 Clash / v2rayN 的 HTTP 端口" },
  { value: "https", label: "HTTPS 代理", hint: "https", note: "代理本身走 TLS 时使用" },
  { value: "socks5", label: "SOCKS5 代理", hint: "socks5", note: "由本地代理解析域名" },
  { value: "socks5h", label: "SOCKS5H 代理", hint: "socks5h", note: "DNS 也交由远端代理解析" },
];

interface FormState {
  id: string | null;
  name: string;
  protocol: ProxyProtocol;
  url: string;
}

const emptyForm: FormState = { id: null, name: "", protocol: "http", url: "" };

/** 常见本地代理端口，点一下即可填入 */
const EXAMPLES: { label: string; protocol: ProxyProtocol; url: string }[] = [
  { label: "Clash 7897", protocol: "http", url: "127.0.0.1:7897" },
  { label: "v2rayN 10808", protocol: "http", url: "127.0.0.1:10808" },
  { label: "SOCKS5 1080", protocol: "socks5", url: "127.0.0.1:1080" },
];

export function ProxyPanel() {
  const items = useProxyStore((s) => s.items);
  const error = useProxyStore((s) => s.error);
  const save = useProxyStore((s) => s.save);
  const remove = useProxyStore((s) => s.remove);
  const clearError = useProxyStore((s) => s.clearError);

  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const editing = form.id !== null;
  const protocolMeta = useMemo(
    () => PROTOCOLS.find((p) => p.value === form.protocol) ?? PROTOCOLS[0],
    [form.protocol],
  );

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), 2200);
    return () => window.clearTimeout(timer);
  }, [justSaved]);

  const patch = (next: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...next }));
    if (error) clearError();
  };

  const startEdit = (entry: ProxyEntry) => {
    setPendingDelete(null);
    setJustSaved(false);
    setForm({
      id: entry.id,
      name: entry.name,
      protocol: (PROTOCOLS.find((p) => p.value === entry.protocol)?.value ??
        "http") as ProxyProtocol,
      url: entry.url,
    });
    clearError();
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const info = await save({
      id: form.id,
      name: form.name,
      protocol: form.protocol,
      url: form.url,
    });
    setSaving(false);
    if (!info) {
      setForm(emptyForm);
      setJustSaved(true);
    }
  };

  const doDelete = async (id: string) => {
    await remove(id);
    setPendingDelete(null);
    if (form.id === id) setForm(emptyForm);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="px-frame flex items-start gap-2 px-2.5 py-2">
        <Cable className="mt-[2px] h-4 w-4 shrink-0 text-moss" />
        <div className="min-w-0 text-[10px] leading-4 text-ink-soft">
          在这里维护常用代理，配置后会出现在
          <span className="text-ink"> 拉取仓库</span> 的「网络代理」下拉框中，
          <span className="text-ink"> 项目初始化</span> 弹窗也可直接选用。
          <br />
          <span className="text-ink-soft/80">
            仅对 HTTPS 仓库生效；SSH 仓库（git@…）不经过 http 代理，拉取时会自动忽略。
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-2.5">
        {/* 表单 */}
        <div className="px-frame flex w-[286px] shrink-0 flex-col p-2.5">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[13px]">{editing ? "编辑代理" : "添加代理"}</h2>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setForm(emptyForm);
                  clearError();
                }}
                className="flex items-center gap-0.5 text-[10px] text-ink-soft hover:text-ink"
              >
                <X className="h-3 w-3" />
                取消编辑
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div>
              <label className="px-label mb-0.5 block">名称（可选）</label>
              <Input
                value={form.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="留空则用地址命名"
                spellCheck={false}
                disabled={saving}
              />
            </div>

            <div>
              <label className="px-label mb-0.5 block">协议类型</label>
              <PixelSelect
                value={form.protocol}
                options={PROTOCOLS.map((p) => ({
                  value: p.value,
                  label: p.label,
                  hint: p.hint,
                }))}
                onChange={(value) => patch({ protocol: value as ProxyProtocol })}
                disabled={saving}
                ariaLabel="代理协议类型"
              />
              <p className="mt-0.5 text-[9px] leading-[1.5] text-ink-soft/85">{protocolMeta.note}</p>
            </div>

            <div>
              <label className="px-label mb-0.5 block">代理地址</label>
              <Input
                value={form.url}
                onChange={(e) => patch({ url: e.target.value })}
                placeholder="127.0.0.1:7897"
                spellCheck={false}
                disabled={saving}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
              />
              <p className="mt-0.5 text-[9px] leading-[1.5] text-ink-soft/85">
                主机:端口，端口必填；也可直接粘贴完整地址
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            <Button onClick={() => void submit()} disabled={saving}>
              {editing ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {saving ? "保存中…" : editing ? "保存修改" : "添加代理"}
            </Button>
            {justSaved && (
              <span className="flex items-center gap-0.5 text-[10px] text-moss">
                <Check className="h-3 w-3" />
                已保存
              </span>
            )}
          </div>

          {error && (
            <div className="mt-2 border-2 border-danger bg-danger/10 px-2 py-1.5">
              <div className="text-[11px] text-danger">✖ {error.message}</div>
              {error.detail && (
                <div className="mt-0.5 max-h-14 overflow-auto text-[10px] text-danger/80">
                  {error.detail}
                </div>
              )}
            </div>
          )}

          <div className="mt-2 border-t-2 border-ink/20 pt-1.5">
            <div className="mb-1 text-[9px] text-ink-soft">快速填入常见端口</div>
            <div className="flex flex-wrap gap-1">
              {EXAMPLES.map((example) => (
                <button
                  key={example.url}
                  type="button"
                  onClick={() => patch({ protocol: example.protocol, url: example.url })}
                  className="border border-ink/40 bg-paper-2 px-1 text-[9px] leading-[1.8] text-ink-soft hover:border-ink hover:bg-leaf/30 hover:text-ink"
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>

          <div className="px-inset mt-auto p-1.5 text-[9px] leading-[1.6] text-ink-soft">
            代理地址会写入 git 的
            <br />
            <span className="text-ink">http.proxy / https.proxy</span>
            <br />
            仅作用于本工具发起的拉取与初始化
          </div>
        </div>

        {/* 已保存列表 */}
        <div className="px-frame flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-ink bg-paper-2 px-2 py-1">
            <span className="text-[11px]">已保存的代理</span>
            <span className="text-[10px] text-ink-soft">{items.length} 条</span>
          </div>

          {items.length === 0 ? (
            <div className="dither flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5">
              <Cable className="h-9 w-9 text-ink/35" />
              <span className="text-[12px] text-ink">还没有配置代理</span>
              <span className="text-[10px] text-ink-soft">在左侧填写协议与地址，添加后可在此复用</span>
            </div>
          ) : (
            <ul className="dither min-h-0 flex-1 overflow-auto p-1.5">
              {items.map((entry) => {
                const active = form.id === entry.id;
                return (
                  <li
                    key={entry.id}
                    className={cn(
                      "mb-1.5 border-2 px-2 py-1.5 last:mb-0",
                      active
                        ? "border-ink bg-leaf/25"
                        : "border-ink/35 bg-card hover:border-ink/70",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                        {entry.name}
                      </span>
                      <span className="shrink-0 border border-ink/40 bg-paper-2 px-1 text-[9px] leading-[1.6] text-ink-soft">
                        {entry.protocol}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <span className="min-w-0 flex-1 truncate text-[10px] text-ink-soft">
                        {entry.url}
                      </span>
                      {pendingDelete === entry.id ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void doDelete(entry.id)}
                            className="border border-danger bg-danger px-1 text-[9px] leading-[1.6] text-[#fdfaf1] hover:brightness-110"
                          >
                            删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(null)}
                            className="border border-ink/40 px-1 text-[9px] leading-[1.6] text-ink-soft hover:text-ink"
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <span className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            aria-label="编辑代理"
                            onClick={() => startEdit(entry)}
                            className="border border-ink/40 p-[2px] text-ink-soft hover:border-ink hover:text-ink"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="删除代理"
                            onClick={() => setPendingDelete(entry.id)}
                            className="border border-ink/40 p-[2px] text-ink-soft hover:border-danger hover:text-danger"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
