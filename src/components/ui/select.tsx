import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PixelSelectOption {
  value: string;
  label: string;
  /** 右侧次要说明，如协议名 */
  hint?: string;
}

interface PixelSelectProps {
  value: string;
  options: PixelSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** 向上展开，适合放在弹窗底部 */
  dropUp?: boolean;
  ariaLabel?: string;
}

/**
 * 像素风下拉选择：自绘面板，视觉与整体硬边框风格一致。
 * 用 button + 绝对定位面板实现，避免原生 <select> 破坏风格。
 */
export function PixelSelect({
  value,
  options,
  onChange,
  placeholder = "请选择",
  disabled = false,
  className,
  dropUp = false,
  ariaLabel,
}: PixelSelectProps) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.value === value);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex h-8 w-full items-center gap-1.5 border-2 border-ink bg-[#fffdf6] px-2 text-left text-[12px]",
          "shadow-[inset_2px_2px_0_0_rgba(51,66,47,0.16)] outline-none",
          "disabled:cursor-not-allowed disabled:bg-paper-2/70 disabled:opacity-70",
          open && "bg-white shadow-[inset_2px_2px_0_0_rgba(51,66,47,0.08),0_0_0_2px_var(--leaf)]",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            current ? "text-ink" : "text-ink/35",
          )}
        >
          {current ? current.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-ink-soft transition-transform duration-75",
            open && "rotate-180",
          )}
        />
      </button>

      {open && !disabled && (
        <div
          role="listbox"
          className={cn(
            "absolute left-0 z-50 max-h-[196px] w-full min-w-[180px] overflow-auto border-2 border-ink bg-card",
            "shadow-[3px_3px_0_0_var(--ink)]",
            dropUp ? "bottom-full mb-1" : "top-full mt-1",
          )}
        >
          {options.length === 0 ? (
            <div className="px-2 py-1.5 text-[11px] text-ink-soft">暂无可选项</div>
          ) : (
            options.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => pick(option.value)}
                  className={cn(
                    "flex w-full items-center gap-1.5 border-b border-ink/15 px-2 py-1.5 text-left text-[11px] last:border-b-0",
                    active ? "bg-leaf/45 text-ink" : "text-ink-soft hover:bg-paper-2 hover:text-ink",
                  )}
                >
                  <span className="w-3 shrink-0">
                    {active && <Check className="h-3 w-3 text-ink" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.hint && (
                    <span className="shrink-0 border border-ink/30 px-1 text-[9px] leading-[1.5] text-ink-soft">
                      {option.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
