import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function Modal({ open, title, onClose, children, footer, width = 400 }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-6">
      <div className="px-frame flex max-h-full w-full flex-col" style={{ maxWidth: width }}>
        <div className="flex shrink-0 items-center justify-between border-b-2 border-ink bg-paper-2 px-2.5 py-1.5">
          <span className="text-[13px]">{title}</span>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="关闭">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">{children}</div>
        {footer ? (
          <div className="flex shrink-0 justify-end gap-2 border-t-2 border-ink bg-paper-2/70 px-2.5 py-2">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
