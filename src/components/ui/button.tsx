import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap border-2 border-ink",
    "text-[12px] leading-none select-none",
    "transition-[transform,box-shadow,background-color,color] duration-75",
    "disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none",
    "active:translate-x-[2px] active:translate-y-[2px]",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-moss text-[#fdfaf1] shadow-[3px_3px_0_0_var(--ink)] hover:bg-leaf hover:text-ink active:shadow-[1px_1px_0_0_var(--ink)]",
        outline:
          "bg-card text-ink shadow-[3px_3px_0_0_var(--ink)] hover:bg-paper-2 active:shadow-[1px_1px_0_0_var(--ink)]",
        secondary:
          "bg-paper-2 text-ink shadow-[3px_3px_0_0_var(--ink)] hover:bg-paper-3 active:shadow-[1px_1px_0_0_var(--ink)]",
        destructive:
          "bg-danger text-[#fdfaf1] shadow-[3px_3px_0_0_var(--ink)] hover:brightness-110 active:shadow-[1px_1px_0_0_var(--ink)]",
        ghost:
          "border-transparent bg-transparent shadow-none hover:bg-ink/10 active:translate-x-0 active:translate-y-0",
        link: "border-transparent bg-transparent text-moss underline underline-offset-4 shadow-none hover:text-ink",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2 text-[12px]",
        lg: "h-9 px-4",
        icon: "h-7 w-7 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
