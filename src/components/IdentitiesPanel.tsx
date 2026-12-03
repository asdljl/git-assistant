import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Save, Star, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIdentityStore } from "@/stores/identities";
import { cn } from "@/lib/utils";
import type { IdentityEntry } from "@/types";

interface FormState {
  id: string | null;
  name: string;
  email: string;
  isDefault: boolean;
}

const emptyForm: FormState = { id: null, name: "", email: "", isDefault: false };

export function IdentitiesPanel() {
  const items = useIdentityStore((s) => s.items);
  const error = useIdentityStore((s) => s.error);
  const save = useIdentityStore((s) => s.save);
  const remove = useIdentityStore((s) => s.remove);
  const clearError = useIdentityStore((s) => s.clearError);

  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const editing = form.id !== null;

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), 2200);
    return () => window.clearTimeout(timer);
  }, [justSaved]);

  const patch = (next: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...next }));
    if (error) clearError();
  };

  const startEdit = (entry: IdentityEntry) => {
    setPendingDelete(null);
    setJustSaved(false);
    setForm({
      id: entry.id,
      name: entry.name,
      email: entry.email,
      isDefault: entry.isDefault,
    });
    clearError();
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const info = await save({
      id: form.id,
      name: form.name,
      email: form.email,
      isDefault: form.isDefault,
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
        <UserRound className="mt-[2px] h-4 w-4 shrink-0 text-moss" />
        <div className="min-w-0 text-[10px] leading-4 text-ink-soft">
          在这里维护常用的 Git 用户名与邮箱，配置后会出现在
          <span className="text-ink"> 项目初始化</span> 弹窗的「Git 身份」下拉框中。
          <br />
          <span className="text-ink-soft/80">
            写入的是该仓库的 <span className="text-ink">git config --local</span>
            ，不修改全局 user.name / user.email；一个身份也可以同时用于多个项目。
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-2.5">
        {/* 表单 */}
        <div className="px-frame flex w-[286px] shrink-0 flex-col p-2.5">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[13px]">{editing ? "编辑身份" : "添加身份"}</h2>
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
              <label className="px-label mb-0.5 block">Git 用户名 user.name</label>
              <Input
                value={form.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="例如 Zhang San"
                spellCheck={false}
                disabled={saving}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
              />
            </div>

            <div>
              <label className="px-label mb-0.5 block">Git 邮箱 user.email</label>
              <Input
                value={form.email}
                onChange={(e) => patch({ email: e.target.value })}
                placeholder="例如 zhangsan@example.com"
                spellCheck={false}
                disabled={saving}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
              />
              <p className="mt-0.5 text-[9px] leading-[1.5] text-ink-soft/85">
                建议与代码托管平台账号的提交邮箱一致
              </p>
            </div>

            <button
              type="button"
              onClick={() => patch({ isDefault: !form.isDefault })}
              disabled={saving}
              className={cn(
                "flex w-full items-center gap-1.5 border-2 px-1.5 py-1 text-left text-[11px]",
                form.isDefault
                  ? "border-ink bg-leaf/30 text-ink"
                  : "border-ink/35 bg-card text-ink-soft hover:border-ink/60",
              )}
            >
              <span
                className={cn(
                  "flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 border-ink",
                  form.isDefault ? "bg-leaf" : "bg-[#fffdf6]",
                )}
              >
                {form.isDefault && <Check className="h-2.5 w-2.5 text-[#23301c]" />}
              </span>
              设为默认身份
              <span className="ml-auto text-[9px] text-ink-soft/85">初始化时自动选中</span>
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            <Button onClick={() => void submit()} disabled={saving}>
              {editing ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {saving ? "保存中…" : editing ? "保存修改" : "添加身份"}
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

          <div className="px-inset mt-auto p-1.5 text-[9px] leading-[1.6] text-ink-soft">
            身份只保存用户名与邮箱
            <br />
            <span className="text-ink">不保存任何密码 / Token</span>
            <br />
            推送鉴权仍由系统凭据管理器负责
          </div>
        </div>

        {/* 已保存列表 */}
        <div className="px-frame flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-ink bg-paper-2 px-2 py-1">
            <span className="text-[11px]">已保存的身份</span>
            <span className="text-[10px] text-ink-soft">{items.length} 条</span>
          </div>

          {items.length === 0 ? (
            <div className="dither flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5">
              <UserRound className="h-9 w-9 text-ink/35" />
              <span className="text-[12px] text-ink">还没有配置身份</span>
              <span className="text-[10px] text-ink-soft">
                在左侧填写用户名与邮箱，初始化项目时即可直接选用
              </span>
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
                      {entry.isDefault && (
                        <span className="flex shrink-0 items-center gap-0.5 border border-ink/40 bg-leaf/40 px-1 text-[9px] leading-[1.6] text-[#2d4423]">
                          <Star className="h-2.5 w-2.5" />
                          默认
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <span className="min-w-0 flex-1 truncate text-[10px] text-ink-soft">
                        {entry.email}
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
                            aria-label="编辑身份"
                            onClick={() => startEdit(entry)}
                            className="border border-ink/40 p-[2px] text-ink-soft hover:border-ink hover:text-ink"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="删除身份"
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
