// Liqui Design の Toast（https://liqui.design/docs/components/toast、MIT）を UI SDK の上に置き換えた物。
import {
  createToaster,
  Toast as UiToast,
  ToastRegion as UiToastRegion,
  ToastTitle,
} from "@ui-sdk/react/toast";
import type { ComponentProps } from "react";
import { Glass, type GlassProps } from "./glass.tsx";

const TOAST_GLASS = {
  radius: 20,
  blur: 2,
  refraction: 60,
  bezel: 14,
  frost: 0.8,
} satisfies Partial<GlassProps>;

export { createToaster };

export function Toasts({
  glass,
  ...props
}: Omit<ComponentProps<typeof UiToastRegion>, "children"> & {
  glass?: Partial<GlassProps>;
}) {
  return (
    <UiToastRegion side="top" align="center" {...props}>
      {() => (
        <UiToast className="pointer-events-auto absolute left-1/2 max-w-[calc(100vw-20px)] -translate-x-1/2 list-none transition-[opacity,translate] duration-200 data-[ending-style]:-translate-y-3 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-3 data-[starting-style]:opacity-0">
          <Glass
            {...TOAST_GLASS}
            {...glass}
            contentClassName="flex min-h-10 items-center px-4 py-1 text-[13px] font-medium whitespace-nowrap text-[var(--lq-text)]"
          >
            <ToastTitle />
          </Glass>
        </UiToast>
      )}
    </UiToastRegion>
  );
}
