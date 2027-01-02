// Liqui Design の Input（https://liqui.design/docs/components/input、MIT）の面を、UI SDK の Textarea に載せた物。
import { Textarea as UiTextarea } from "@ui-sdk/react/textarea";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";

export function Textarea({
  className,
  ...props
}: ComponentProps<typeof UiTextarea>) {
  return (
    <UiTextarea
      {...props}
      className={cn(
        "block w-full resize-none overscroll-contain rounded-lg border-none px-3 py-2 font-[inherit] text-[13px] leading-[1.5] outline-none max-[760px]:text-[16px]",
        "bg-[var(--lq-control)] text-[var(--lq-text)] shadow-[inset_0_0_0_1px_var(--lq-control-rim)] placeholder:text-[var(--lq-text-dim)]",
        "focus-visible:shadow-[inset_0_0_0_1px_var(--lq-accent),0_0_0_3px_color-mix(in_srgb,var(--lq-accent)_30%,transparent)]",
        "data-[disabled]:opacity-50",
        className,
      )}
    />
  );
}
