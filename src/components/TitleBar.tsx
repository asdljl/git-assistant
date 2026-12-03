import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cn } from "@/lib/utils";

const appWindow = getCurrentWindow();

/** 小号像素标识：山丘 + 太阳 */
function PixelMark() {
  return (
    <svg
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className="h-[18px] w-[18px] shrink-0"
      data-tauri-drag-region
    >
      <rect width="16" height="16" fill="#33422F" />
      <rect x="1" y="1" width="14" height="14" fill="#9CC7D6" />
      <rect x="3" y="3" width="4" height="4" fill="#E9B44C" />
      <rect x="1" y="9" width="14" height="6" fill="#8FBF7A" />
      <rect x="1" y="12" width="14" height="3" fill="#5F8C51" />
      <rect x="9" y="7" width="2" height="5" fill="#33422F" />
      <rect x="7" y="5" width="6" height="3" fill="#5F8C51" />
    </svg>
  );
}

/** 像素轮廓图标（全部用矩形拼，保证锯齿硬边） */
function Glyph({ kind }: { kind: "min" | "max" | "restore" | "close" }) {
  const common = { shapeRendering: "crispEdges" as const, viewBox: "0 0 16 16", className: "h-[13px] w-[13px]" };

  if (kind === "min") {
    return (
      <svg {...common}>
        <rect x="3" y="10" width="10" height="2" fill="currentColor" />
      </svg>
    );
  }

  if (kind === "max") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="10" height="2" fill="currentColor" />
        <rect x="3" y="11" width="10" height="2" fill="currentColor" />
        <rect x="3" y="5" width="2" height="6" fill="currentColor" />
        <rect x="11" y="5" width="2" height="6" fill="currentColor" />
      </svg>
    );
  }

  if (kind === "restore") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="8" height="2" fill="currentColor" />
        <rect x="3" y="3" width="2" height="6" fill="currentColor" />
        <rect x="5" y="9" width="8" height="2" fill="currentColor" />
        <rect x="11" y="9" width="2" height="2" fill="currentColor" />
        <rect x="9" y="5" width="2" height="4" fill="currentColor" />
        <rect x="9" y="5" width="4" height="2" fill="currentColor" />
        <rect x="11" y="7" width="2" height="2" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <rect x="3" y="3" width="2" height="2" fill="currentColor" />
      <rect x="5" y="5" width="2" height="2" fill="currentColor" />
      <rect x="7" y="7" width="2" height="2" fill="currentColor" />
      <rect x="9" y="9" width="2" height="2" fill="currentColor" />
      <rect x="11" y="11" width="2" height="2" fill="currentColor" />
      <rect x="11" y="3" width="2" height="2" fill="currentColor" />
      <rect x="9" y="5" width="2" height="2" fill="currentColor" />
      <rect x="5" y="9" width="2" height="2" fill="currentColor" />
      <rect x="3" y="11" width="2" height="2" fill="currentColor" />
    </svg>
  );
}

type CtrlKind = "min" | "max" | "close";

function WindowButton({
  kind,
  label,
  glyph,
  onClick,
  danger,
}: {
  kind: CtrlKind;
  label: string;
  glyph: "min" | "max" | "restore" | "close";
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      data-kind={kind}
      className={cn(
        "group flex h-full w-[32px] items-center justify-center border-l-2 border-ink text-ink",
        "transition-none active:translate-y-[1px] active:shadow-none",
        danger ? "hover:bg-danger hover:text-[#fdf6e6]" : "hover:bg-leaf",
        "hover:shadow-[inset_0_-3px_0_0_rgba(51,66,47,0.35)]",
      )}
    >
      <Glyph kind={glyph} />
    </button>
  );
}

/**
 * 自绘标题栏：去掉系统边框后由它承担拖拽、最小化、最大化/还原、关闭。
 * 左右留出硬边框，与下方内容区的像素风格保持一致。
 */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const sync = () => {
      void appWindow.isMaximized().then((v) => {
        if (!disposed) setMaximized(v);
      });
    };

    sync();
    void appWindow
      .onResized(() => sync())
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return (
    <div
      data-tauri-drag-region
      className="flex h-[32px] shrink-0 items-stretch justify-between border-b-[3px] border-ink bg-paper-2 select-none"
    >
      <div className="flex min-w-0 items-center gap-1.5 pl-2.5" data-tauri-drag-region>
        <PixelMark />
        <span className="text-[11px] leading-none" data-tauri-drag-region>
          Git Assistant
        </span>
        <span className="text-[9px] leading-none text-ink-soft" data-tauri-drag-region>
          ◆ 吉卜力像素版
        </span>
      </div>

      <div className="flex shrink-0 items-stretch">
        <WindowButton
          kind="min"
          label="最小化"
          glyph="min"
          onClick={() => void appWindow.minimize()}
        />
        <WindowButton
          kind="max"
          label={maximized ? "向下还原" : "最大化"}
          glyph={maximized ? "restore" : "max"}
          onClick={() => void appWindow.toggleMaximize()}
        />
        <WindowButton
          kind="close"
          label="关闭"
          glyph="close"
          danger
          onClick={() => void appWindow.close()}
        />
      </div>
    </div>
  );
}
