import { Popover, PopoverContent } from "@scryflow/ui/popover";
import type { KeyboardEvent, ReactNode } from "react";
import { PATH } from "./path.ts";
import type { Attachment } from "./types.ts";

export interface Card {
  name: string;
  at: () => DOMRect;
  save: () => void;
  inside: () => ReactNode;
}

export function Card({ name, at, save, inside }: Card) {
  const keyed = (e: KeyboardEvent) => {
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.nativeEvent.isComposing &&
      e.target instanceof HTMLTextAreaElement
    ) {
      e.preventDefault();
      save();
    }
  };
  return (
    <Popover open dismissible={false} modal={false}>
      <PopoverContent
        className="note-card pointer-events-auto w-72"
        contentClassName="max-h-[calc(100vh-24px)] overflow-auto p-3"
        glass={{ radius: 16, frost: 1 }}
        aria-label={name}
        anchor={{ getBoundingClientRect: at }}
        side={innerWidth > 760 ? "right" : "bottom"}
        align="start"
        sideOffset={14}
        collisionPadding={10}
        initialFocus="textarea"
        finalFocus="none"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={keyed}
        >
          {inside()}
        </form>
      </PopoverContent>
    </Popover>
  );
}

export function Attached({ all }: { all: Attachment[] }) {
  if (!all.length) return null;
  return (
    <div className="attached">
      {all.map(({ id, name, type }) => {
        const src = `${PATH}/attachment?${new URLSearchParams({ id, type })}`;
        return type.startsWith("image/") ? (
          <a key={id} href={src} target="_blank" rel="noreferrer">
            <img src={src} alt={name} />
          </a>
        ) : (
          <a key={id} href={src} download={name}>
            {name}
          </a>
        );
      })}
    </div>
  );
}
