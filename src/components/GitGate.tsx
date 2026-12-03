import { useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/button";
import { useEnvStore } from "@/stores/env";
import heroArt from "@/assets/art/hero.jpg";

const GIT_DOWNLOAD_URL = "https://git-scm.com/downloads";

/**
 * Git 环境门禁：未检测到 Git 时全屏提示，仅引导官网下载 + 重新检测，
 * 不开放任何功能入口（按需求）。
 */
export function GitGate() {
  const checkEnv = useEnvStore((s) => s.checkEnv);
  const [checking, setChecking] = useState(false);

  return (
    <div className="relative flex h-full w-full items-center justify-center p-6">
      <img
        src={heroArt}
        alt=""
        className="pixelated absolute inset-0 h-full w-full object-cover opacity-45"
        style={{ objectPosition: "50% 42%" }}
      />
      <div className="absolute inset-0 bg-paper/55" />

      <div className="px-frame relative w-full max-w-[430px] p-3.5">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center border-2 border-ink bg-sun">
            <Download className="h-4 w-4 text-ink" />
          </span>
          <div>
            <h1 className="text-[14px] leading-4">未检测到 Git</h1>
            <p className="text-[10px] text-ink-soft">需要先安装 Git 才能使用本工具</p>
          </div>
        </div>

        <div className="px-inset mb-3 space-y-1.5 p-2 text-[11px] leading-[1.6]">
          <p>本应用通过系统 Git 完成仓库拉取与配置写入，因此必须先安装 Git。</p>
          <p className="text-ink-soft">
            1. 点击下方按钮前往官网下载安装包
            <br />
            2. 按默认选项完成安装
            <br />
            3. 回到本页点击「重新检测」
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Button
            className="w-full"
            onClick={() => {
              void openUrl(GIT_DOWNLOAD_URL);
            }}
          >
            <Download className="h-3.5 w-3.5" />
            前往 Git 官网下载（git-scm.com）
          </Button>
          <Button
            variant="outline"
            className="w-full"
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              await checkEnv();
              setChecking(false);
            }}
          >
            {checking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            已安装完成，重新检测
          </Button>
        </div>
      </div>
    </div>
  );
}

/** 检测中的全屏加载态 */
export function CheckingScreen() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3">
      <div className="flex items-end gap-1">
        <span className="h-3 w-3 bg-moss px-blink" style={{ animationDelay: "0ms" }} />
        <span className="h-5 w-3 bg-leaf px-blink" style={{ animationDelay: "150ms" }} />
        <span className="h-4 w-3 bg-sun px-blink" style={{ animationDelay: "300ms" }} />
      </div>
      <p className="text-[11px] text-ink-soft">正在检测 Git 环境…</p>
    </div>
  );
}
