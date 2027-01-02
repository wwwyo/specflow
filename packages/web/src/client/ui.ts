import { el } from "./dom.ts";
import tune from "@phosphor-icons/core/bold/sliders-horizontal-bold.svg?raw";
import cursor from "@phosphor-icons/core/bold/cursor-bold.svg?raw";
import comment from "@phosphor-icons/core/bold/chat-bold.svg?raw";
import talk from "@phosphor-icons/core/bold/microphone-bold.svg?raw";
import attach from "@phosphor-icons/core/bold/paperclip-bold.svg?raw";
import panel from "@phosphor-icons/core/bold/sidebar-simple-bold.svg?raw";
import less from "@phosphor-icons/core/bold/minus-bold.svg?raw";
import more from "@phosphor-icons/core/bold/plus-bold.svg?raw";
import folder from "@phosphor-icons/core/bold/folder-bold.svg?raw";
import back from "@phosphor-icons/core/bold/arrow-left-bold.svg?raw";
import text from "@phosphor-icons/core/bold/file-text-bold.svg?raw";
import run from "@phosphor-icons/core/bold/play-bold.svg?raw";
import board from "@phosphor-icons/core/bold/squares-four-bold.svg?raw";
import next from "@phosphor-icons/core/bold/caret-right-bold.svg?raw";
import feature from "@phosphor-icons/core/bold/cube-bold.svg?raw";
import flow from "@phosphor-icons/core/bold/flow-arrow-bold.svg?raw";
import check from "@phosphor-icons/core/bold/check-bold.svg?raw";
import close from "@phosphor-icons/core/bold/x-bold.svg?raw";
import again from "@phosphor-icons/core/bold/arrow-counter-clockwise-bold.svg?raw";

export const ICONS = {
  tune,
  cursor,
  comment,
  talk,
  attach,
  panel,
  less,
  more,
  folder,
  back,
  text,
  run,
  board,
  next,
  feature,
  flow,
  check,
  close,
  again,
};
export type IconName = keyof typeof ICONS;
export function iconOf(name: IconName) {
  const icon = el("span", { className: "icon", ariaHidden: "true" });
  icon.innerHTML = ICONS[name];
  return icon;
}
export function button(props: Partial<HTMLButtonElement>, go: () => void) {
  const made = el("button", { type: "button", ...props });
  made.addEventListener("click", go);
  return made;
}
