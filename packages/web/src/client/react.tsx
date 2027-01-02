import { Button } from "@scryflow/ui/button";
import { Toggle, ToggleOwnsSurface } from "@scryflow/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";
import type { ComponentProps, ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { marks } from "./store.ts";
import { ICONS, type IconName } from "./ui.ts";

const dark = matchMedia("(prefers-color-scheme: dark)");
const seats = new Set<() => void>();
dark.addEventListener("change", themed);
document.addEventListener("DOMContentLoaded", themed, { once: true });

export function themed() {
  for (const draw of seats) draw();
}

export function seat<P extends object>(
  at: HTMLElement,
  View: ComponentType<P>,
) {
  const root = createRoot(at);
  let now: P | undefined;
  const paint = () => {
    if (!now || !document.body) return;
    const theme = marks.get("theme");
    at.classList.add("parts");
    at.classList.toggle("dark", theme ? theme === "dark" : dark.matches);
    const props = now;
    flushSync(() => root.render(<View {...props} />));
  };
  seats.add(paint);
  return {
    draw(props: P) {
      now = props;
      paint();
    },
    end() {
      seats.delete(paint);
      root.unmount();
    },
  };
}

export const Icon = ({ name }: { name: IconName }) => (
  <span
    className="icon"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);

export function Tool({
  name,
  label,
  go,
  hint,
  side = "top",
  pressed,
  className,
  ...props
}: {
  name: IconName;
  label: string;
  go: () => void;
  hint?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  pressed?: boolean;
  className?: string;
} & Pick<ComponentProps<typeof Button>, "aria-expanded">) {
  const trigger =
    pressed === undefined ? (
      <Button
        {...props}
        className={className}
        variant="ghost"
        size="icon"
        aria-label={label}
        onClick={go}
      >
        <Icon name={name} />
      </Button>
    ) : (
      <Toggle
        className={className}
        aria-label={label}
        pressed={pressed}
        onPressedChange={go}
      >
        <Icon name={name} />
      </Toggle>
    );
  const tip = (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side={side}>
        {label}
        {hint ? <kbd className="opacity-60">{hint}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
  return pressed === undefined ? (
    tip
  ) : (
    <ToggleOwnsSurface value={false}>{tip}</ToggleOwnsSurface>
  );
}
