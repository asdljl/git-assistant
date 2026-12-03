import { Check, Loader2, Settings2, UserRound, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PixelSelect } from "@/components/ui/select";
import { useInitStore } from "@/stores/init";
import { useIdentityStore } from "@/stores/identities";
import { useProxyStore } from "@/stores/proxies";
import { useUiStore } from "@/stores/ui";

export function InitDialog() {
  const target = useInitStore((s) => s.target);
  const form = useInitStore((s) => s.form);
  const phase = useInitStore((s) => s.phase);
  const error = useInitStore((s) => s.error);
  const setField = useInitStore((s) => s.setField);
  const selectIdentity = useInitStore((s) => s.selectIdentity);
  const submit = useInitStore((s) => s.submit);
  const close = useInitStore((s) => s.close);

  const proxies = useProxyStore((s) => s.items);
  const identities = useIdentityStore((s) => s.items);
  const setTab = useUiStore((s) => s.setTab);

  const applying = phase === "applying";
  const applied = phase === "applied";
  const disabled = applying || applied;

  // 选中的身份可能已被删除 → 退回手动填写，保留已填的值
  const selectedIdentity = identities.find((item) => item.id === form.identityId);

  const identityOptions = [
    ...identities.map((item) => ({
      value: item.id,
      label: item.name,
      hint: item.isDefault ? "默认" : undefined,
    })),
    { value: "", label: "手动填写姓名与邮箱" },
  ];

  const currentProxy = form.proxy?.trim() ?? "";
  const proxyOptions = [
    { value: "", label: "不设置代理（沿用系统配置）" },
    ...proxies.map((proxy) => ({
      value: proxy.url,
      label: proxy.name,
      hint: proxy.protocol,
    })),
  ];
  if (currentProxy && !proxies.some((proxy) => proxy.url === currentProxy)) {
    proxyOptions.push({ value: currentProxy, label: currentProxy, hint: "已写入" });
  }

  const goConfig = (tab: "identity" | "proxy") => {
    close();
    setTab(tab);
  };

  return (
    <Modal
      open={target !== null}
      title={`初始化 · ${target?.repoName ?? ""}`}
      width={420}
      onClose={close}
      footer={
        applied ? (
          <Button onClick={close}>
            <Check className="h-3.5 w-3.5" />
            完成
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close} disabled={applying}>
              取消
            </Button>
            <Button onClick={() => void submit()} disabled={applying}>
              {applying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {applying ? "写入中…" : "写入配置"}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-2.5">
        <p className="text-[10px] leading-4 text-ink-soft">
          以下内容将写入该项目的 <span className="text-ink">git config --local</span>
          ，只影响这个仓库，不修改全局配置。
        </p>

        <div>
          <div className="mb-0.5 flex items-baseline justify-between">
            <label className="px-label block">Git 身份</label>
            <button
              type="button"
              onClick={() => goConfig("identity")}
              className="flex items-center gap-0.5 text-[10px] text-ink-soft hover:text-ink"
            >
              <Settings2 className="h-3 w-3" />
              管理身份
            </button>
          </div>
          <PixelSelect
            value={selectedIdentity?.id ?? ""}
            options={identityOptions}
            onChange={selectIdentity}
            disabled={disabled}
            ariaLabel="Git 身份"
          />

          {selectedIdentity ? (
            <div className="mt-1 flex items-start gap-1.5 border-2 border-ink/30 bg-leaf/15 px-1.5 py-1">
              <UserRound className="mt-[2px] h-3 w-3 shrink-0 text-moss" />
              <div className="min-w-0 text-[10px] leading-4">
                <div className="truncate text-ink">{selectedIdentity.name}</div>
                <div className="truncate text-ink-soft">{selectedIdentity.email}</div>
              </div>
            </div>
          ) : (
            <div className="mt-1 space-y-2">
              <div>
                <label className="px-label mb-0.5 block">Git 用户名 user.name</label>
                <Input
                  value={form.userName}
                  onChange={(e) => setField("userName", e.target.value)}
                  placeholder="例如 Zhang San"
                  disabled={disabled}
                  spellCheck={false}
                />
              </div>
              <div>
                <label className="px-label mb-0.5 block">Git 邮箱 user.email</label>
                <Input
                  value={form.userEmail}
                  onChange={(e) => setField("userEmail", e.target.value)}
                  placeholder="例如 zhangsan@example.com"
                  disabled={disabled}
                  spellCheck={false}
                />
              </div>
              <p className="text-[9px] leading-[1.5] text-ink-soft/85">
                {identities.length === 0
                  ? "还没有保存过身份，可以在「Git 身份」页维护常用用户名与邮箱"
                  : "临时使用的手动填写不会保存到身份列表"}
              </p>
            </div>
          )}
        </div>

        <div>
          <div className="mb-0.5 flex items-baseline justify-between">
            <label className="px-label block">项目级代理（可选）</label>
            <button
              type="button"
              onClick={() => goConfig("proxy")}
              className="flex items-center gap-0.5 text-[10px] text-ink-soft hover:text-ink"
            >
              <Settings2 className="h-3 w-3" />
              管理代理
            </button>
          </div>
          <PixelSelect
            value={currentProxy}
            options={proxyOptions}
            onChange={(value) => setField("proxy", value || null)}
            disabled={disabled}
            ariaLabel="项目级代理"
          />
          <p className="mt-0.5 text-[9px] leading-[1.5] text-ink-soft/85">
            选择后会写入该仓库的 http.proxy / https.proxy
          </p>
        </div>

        {target && (
          <div className="border-t-2 border-ink/25 pt-1.5 text-[10px] text-ink-soft">
            目标目录：<span className="break-all text-ink">{target.localPath}</span>
          </div>
        )}

        {applied && (
          <div className="border-2 border-moss bg-leaf/25 px-2 py-1.5 text-[11px] text-[#2d4423]">
            ✔ 配置已写入并通过回读校验
          </div>
        )}

        {error && (
          <div className="border-2 border-danger bg-danger/10 px-2 py-1.5">
            <div className="text-[11px] text-danger">✖ {error.message}</div>
            {error.detail && (
              <div className="mt-0.5 max-h-16 overflow-auto text-[10px] text-danger/80">
                {error.detail}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
