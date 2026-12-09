import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold",
  {
    variants: {
      variant: {
        success: "bg-successbg text-successtext",
        warning: "bg-warningbg text-warningtext",
        info: "bg-infobg text-infotext",
        danger: "bg-dangerbg text-dangertext",
        neutral: "bg-neutralbg text-neutraltext",
        sandbox: "border border-default bg-warningbg text-warningtext",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { badgeVariants };
