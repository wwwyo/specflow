import { Button } from "@scryflow/ui/button";
import { Textarea } from "@scryflow/ui/textarea";
import type { ReactNode } from "react";
import { el, type Look } from "./dom.ts";
import { Attached, Card } from "./note.tsx";
import { seat, Tool } from "./react.tsx";
import { marks } from "./store.ts";
import { button } from "./ui.ts";
import { listen } from "./voice.ts";
import type {
  Attachment,
  Change,
  Comment,
  Locator,
  Pointed,
  Spot,
} from "./types.ts";

export interface Hit {
  spot: Spot;
  state: string | null;
  html: string;
  locator?: Locator;
  text: string;
  look: Look;
  box: DOMRect;
  scale: number;
}
export interface Stage {
  pick(x: number, y: number): Hit | null;
  sweep(area: DOMRect): Hit[];
  boxes(spot: Spot, state?: string | null): DOMRect[];
}
interface Hooks {
  stage: () => Stage;
  comments: () => Comment[];
  where: (pointed?: Pointed) => Pick<Comment, "ref" | "file">;
  attach: (file: File) => Promise<Attachment | null>;
  send: (change: Change) => Promise<string | null>;
  turned: () => void;
  wheel: (e: WheelEvent) => void;
  blank: () => boolean;
}

const SLOP = 5;

export class Pointing {
  readonly root = el("div", { className: "pointing" });
  on = false;
  readonly #hooks: Hooks;
  readonly #rings = el("div");
  readonly #pins = el("div");
  readonly #layer = el("div", { className: "aim", hidden: true });
  readonly #aimed = el("div");
  readonly #name = el("div", { className: "name", hidden: true });
  readonly #area = el("div", { className: "area", hidden: true });
  #card?: {
    root: HTMLElement;
    paint: () => void;
    end: () => void;
    leave?: () => Promise<boolean>;
  };
  #hush?: () => void;
  lit: (Spot & { state: string | null })[] = [];
  #pointed: Pointed[] = [];

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(
      this.#rings,
      this.#layer,
      this.#aimed,
      this.#name,
      this.#area,
      this.#pins,
    );
    let from: DOMPoint | null = null;
    const swept = (e: PointerEvent) => {
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) < SLOP)
        return null;
      return new DOMRect(
        Math.min(from.x, e.clientX),
        Math.min(from.y, e.clientY),
        Math.abs(e.clientX - from.x),
        Math.abs(e.clientY - from.y),
      );
    };
    this.#layer.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      from = new DOMPoint(e.clientX, e.clientY);
      this.#layer.setPointerCapture(e.pointerId);
    });
    this.#layer.addEventListener("mousedown", (e) => e.preventDefault());
    this.#layer.addEventListener("pointermove", (e) => {
      const area = swept(e);
      this.#area.hidden = !area;
      if (area) place(this.#area, area);
      const hit = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      this.#show(area ? hooks.stage().sweep(area) : hit ? [hit] : []);
    });
    this.#layer.addEventListener("pointercancel", () => {
      from = null;
      this.#area.hidden = true;
    });
    this.#layer.addEventListener("pointerup", async (e) => {
      const area = swept(e);
      const pressed = Boolean(from);
      from = null;
      this.#area.hidden = true;
      if (!pressed) return;
      const one = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      const hits = area ? hooks.stage().sweep(area) : one ? [one] : [];
      if (!hits.length && !hooks.blank()) return;
      this.#show([]);
      const pointed = hits.map(({ spot, state, html, locator }) => ({
        ...spot,
        state,
        html,
        ...(locator && { locator }),
      }));
      if (e.shiftKey && this.#card) this.#add(pointed);
      else if ((await this.#card?.leave?.()) ?? true)
        this.#write(pointed, () => new DOMRect(e.clientX, e.clientY));
    });
    this.#layer.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        hooks.wheel(e);
      },
      { passive: false },
    );
    const tick = () => {
      this.#draw();
      requestAnimationFrame(tick);
    };
    tick();
  }

  #show(hits: Hit[]) {
    fill(
      this.#aimed,
      hits,
      () =>
        el(
          "div",
          { className: "margin" },
          el(
            "div",
            { className: "padding" },
            el("div", { className: "content" }),
          ),
        ),
      (node, { box, scale, look }) => {
        const wide = (sides: readonly number[]) =>
          sides.map((x) => `${x * scale}px`).join(" ");
        const [top, right, bottom, left] = look.margin.map(
          (x) => x * scale,
        ) as [number, number, number, number];
        place(
          node,
          new DOMRect(
            box.x - left,
            box.y - top,
            box.width + left + right,
            box.height + top + bottom,
          ),
        );
        node.style.borderWidth = wide(look.margin);
        const padding = node.firstElementChild;
        if (padding instanceof HTMLElement)
          padding.style.borderWidth = wide(look.padding);
      },
    );
    const [hit, ...more] = hits;
    this.#name.hidden = !hit;
    if (!hit) return;
    this.#name.replaceChildren(
      ...(more.length
        ? [el("b", {}, `${hits.length} elements`)]
        : [el("b", {}, hit.look.name), el("span", {}, hit.look.size)]),
    );
    const top = Math.min(...hits.map(({ box }) => box.top));
    const under = top < 44;
    this.#name.classList.toggle("under", under);
    this.#name.style.translate = `${Math.max(6, Math.min(innerWidth - this.#name.offsetWidth - 6, Math.min(...hits.map(({ box }) => box.left))))}px ${under ? Math.max(...hits.map(({ box }) => box.bottom)) + 8 : top - this.#name.offsetHeight - 8}px`;
  }

  get busy() {
    return Boolean(this.#card);
  }
  turn(on: boolean) {
    this.on = on;
    this.#layer.hidden = !on;
    this.#show([]);
    this.close();
    this.#hooks.turned();
  }
  back() {
    if (this.#card) {
      this.close();
      return true;
    }
    if (this.on) {
      this.turn(false);
      return true;
    }
    return false;
  }
  close() {
    this.#hush?.();
    this.#hush = undefined;
    this.#card?.end();
    this.#card?.root.remove();
    this.#card = undefined;
    this.#pointed = [];
  }

  #draw() {
    const stage = this.#hooks.stage();
    fill(
      this.#rings,
      [...this.#pointed, ...this.lit].flatMap((x) => stage.boxes(x, x.state)),
      () => el("div", { className: "box" }),
      place,
    );
    const pins = this.#hooks.comments().flatMap((note, i) => {
      const [first] = note.elements;
      const [box] = first ? stage.boxes(first, first.state) : [];
      return box ? [{ note, box, no: i + 1 }] : [];
    });
    fill(
      this.#pins,
      pins,
      () => el("span"),
      (seat, { note, box, no }) => {
        const pin = seat.querySelector("button") ?? this.#pin(seat);
        this.#pinned.set(pin, () => this.read(note, box));
        pin.style.translate = `${Math.min(innerWidth - 24, box.right - 10)}px ${Math.max(2, box.top - 10)}px`;
        if (pin.textContent !== String(no)) pin.textContent = String(no);
        pin.classList.toggle("done", note.resolved);
        pin.ariaLabel = `Comment ${no}: ${note.body}`;
      },
    );
  }
  readonly #pinned = new WeakMap<HTMLButtonElement, () => void>();
  #pin(seat: HTMLElement) {
    const pin = button({ className: "pin" }, () => this.#pinned.get(pin)?.());
    seat.append(pin);
    return pin;
  }
  #open(
    at: () => DOMRect | undefined,
    name: string,
    save: () => void,
    inside: () => ReactNode,
    leave?: () => Promise<boolean>,
  ) {
    this.close();
    const root = el("div");
    const card = seat(root, Card);
    let last = new DOMRect(innerWidth / 2, innerHeight / 3);
    const paint = () =>
      card.draw({ name, at: () => (last = at() ?? last), save, inside });
    this.#card = { root, paint, end: card.end, ...(leave && { leave }) };
    this.root.append(root);
    paint();
    const area = root.querySelector("textarea");
    if (!area) throw new Error("no textarea");
    return area;
  }
  about(label: string, node: Element, state: string | null = null) {
    this.#write([{ page: "", at: [], label, state, html: "" }], () =>
      node.getBoundingClientRect(),
    );
  }
  #files(changed: () => void) {
    const picker = el("input", { type: "file", multiple: true });
    const held = {
      all: [] as Attachment[],
      why: "",
      pasted: (e: {
        clipboardData: DataTransfer | null;
        preventDefault: () => void;
      }) => {
        const files = [...(e.clipboardData?.files ?? [])];
        if (!files.length) return;
        e.preventDefault();
        void add(files);
      },
      button: (
        <Tool name="attach" label="Attach a file" go={() => picker.click()} />
      ),
    };
    const add = async (files: File[]) => {
      const put = await Promise.all(files.map((x) => this.#hooks.attach(x)));
      held.all = [...held.all, ...put.filter((x) => x !== null)];
      held.why = put.includes(null)
        ? "Couldn’t attach the file. It has to be under 10 MB"
        : "";
      changed();
    };
    picker.addEventListener("change", () => {
      void add([...(picker.files ?? [])]);
      picker.value = "";
    });
    return held;
  }
  #write(pointed: Pointed[], at: () => DOMRect) {
    let [on, why] = [false, ""];
    const files = this.#files(() => this.#card?.paint());
    const turn = (to: boolean) => {
      this.#hush?.();
      this.#hush = to
        ? listen?.(area, (said) => {
            marks.set("voice", false);
            turn(false);
            why = said;
            this.#card?.paint();
          })
        : undefined;
      [on, why] = [to, ""];
      this.#card?.paint();
    };
    const leave = async () => {
      const text = area.value.trim();
      if (!text) return true;
      why =
        (await this.#hooks.send({
          kind: "put",
          comment: {
            id: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            body: text,
            attachments: files.all,
            ...this.#hooks.where(this.#pointed[0]),
            elements: this.#pointed,
            env: {
              url: location.origin,
              size: marks.get("size") ?? `${innerWidth}x${innerHeight}`,
              theme:
                marks.get("theme") ??
                (matchMedia("(prefers-color-scheme: dark)").matches
                  ? "dark"
                  : "light"),
            },
          },
        })) ?? "";
      if (why) {
        this.#card?.paint();
        return false;
      }
      this.close();
      return true;
    };
    const typed = () => {
      if (on) turn(false);
    };
    const area = this.#open(
      at,
      "New comment",
      () => void leave(),
      () => (
        <>
          <small>{names(this.#pointed)}</small>
          <Textarea
            autoResize
            className="max-h-[40vh] min-h-16"
            aria-label="Comment"
            placeholder={on ? "Listening…" : "What should it do?"}
            onInput={typed}
            onCompositionStart={typed}
            onPaste={files.pasted}
          />
          <Attached all={files.all} />
          {why || files.why ? <p className="why">{why || files.why}</p> : null}
          <div className="ends items-center">
            {listen ? (
              <span className="talk" onMouseDown={(e) => e.preventDefault()}>
                <Tool
                  name="talk"
                  label={on ? "Stop" : "Talk"}
                  pressed={on}
                  className="data-[pressed]:bg-[var(--lq-danger)] data-[pressed]:text-white data-[pressed]:hover:bg-[var(--lq-danger)]"
                  go={() => {
                    marks.set("voice", !on);
                    turn(!on);
                  }}
                />
              </span>
            ) : null}
            {files.button}
            <Button type="submit" variant="accent" size="sm">
              Comment
            </Button>
          </div>
        </>
      ),
      leave,
    );
    this.#add(pointed);
    turn(Boolean(listen) && (marks.get("voice") ?? true));
  }
  #add(pointed: Pointed[]) {
    const key = ({ state, at }: Pointed) => `${state} ${at.join()}`;
    const [old, next] = [
      new Set(this.#pointed.map(key)),
      new Set(pointed.map(key)),
    ];
    const left = [
      ...this.#pointed.filter((x) => !next.has(key(x))),
      ...pointed.filter((x) => !old.has(key(x))),
    ];
    if (left.length) this.#pointed = left;
    this.#card?.paint();
  }
  read(note: Comment, beside: DOMRect) {
    const send = async (change: Change) => {
      if ((await this.#hooks.send(change)) === null) this.close();
    };
    const [first] = note.elements;
    const files = this.#files(() => this.#card?.paint());
    const area = this.#open(
      () =>
        (first && this.#hooks.stage().boxes(first, first.state)[0]) ?? beside,
      "Comment",
      () => {
        const reply = area.value.trim();
        if (reply || files.all.length)
          void send({
            kind: "reply",
            id: note.id,
            reply: {
              id: crypto.randomUUID(),
              by: "person",
              createdAt: new Date().toISOString(),
              body: reply,
              attachments: files.all,
            },
          });
      },
      () => (
        <>
          <small>{names(note.elements)}</small>
          <p>{note.body}</p>
          <Attached all={note.attachments} />
          {note.replies.map(({ id, by, userId, body, attachments }) => (
            <div key={id} className="contents">
              <p>
                <small>{by === "agent" ? "Agent" : (userId ?? "You")}</small>
                {body}
              </p>
              <Attached all={attachments} />
            </div>
          ))}
          <Textarea
            autoResize
            className="max-h-[40vh] min-h-9"
            aria-label="Reply"
            placeholder="Reply"
            rows={1}
            onPaste={files.pasted}
          />
          <Attached all={files.all} />
          {files.why ? <p className="why">{files.why}</p> : null}
          <div className="ends items-center">
            {files.button}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void send({ kind: "gone", id: note.id })}
            >
              Delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void send({
                  kind: "resolve",
                  id: note.id,
                  resolved: !note.resolved,
                })
              }
            >
              {note.resolved ? "Reopen" : "Resolve"}
            </Button>
          </div>
        </>
      ),
    );
    this.#pointed = note.elements;
  }
}

const names = (pointed: Pointed[]) =>
  pointed.length > 1
    ? `${pointed.length} elements: ${pointed.map(({ label }) => label).join(", ")}`
    : (pointed[0]?.label ?? "");
const place = (node: HTMLElement, { x, y, width, height }: DOMRect) => {
  node.style.translate = `${x}px ${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
};
function fill<T>(
  root: HTMLElement,
  items: T[],
  make: () => HTMLElement,
  set: (node: HTMLElement, item: T) => void,
) {
  while (root.childElementCount > items.length) root.lastElementChild?.remove();
  while (root.childElementCount < items.length) root.append(make());
  items.forEach((item, i) => {
    const node = root.children[i];
    if (node instanceof HTMLElement) set(node, item);
  });
}
