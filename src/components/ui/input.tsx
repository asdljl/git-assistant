import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full border-2 border-ink bg-[#fffdf6] px-2 text-[12px] text-ink",
        "shadow-[inset_2px_2px_0_0_rgba(51,66,47,0.16)] outline-none",
        "placeholder:text-ink/30",
        "focus:bg-white focus:shadow-[inset_2px_2px_0_0_rgba(51,66,47,0.08),0_0_0_2px_var(--leaf)]",
        "disabled:cursor-not-allowed disabled:bg-paper-2/70 disabled:opacity-70",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
