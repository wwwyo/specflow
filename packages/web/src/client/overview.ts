import type { Board, Row, Tag, Tile } from "./board.ts";
import { Camera } from "./camera.ts";
import { el, find, hitIn, sleep, spotOf, textOf, within } from "./dom.ts";
import { show } from "./snapshot.ts";
import type { Hit, Stage } from "./pointing.tsx";
import type { Paper } from "./flows.ts";
import { locatorOf } from "./locate.ts";
import { noteOf, sheetOf } from "./spec.ts";
import { seat } from "./react.tsx";
import { Zoom } from "./tools.tsx";
import { button } from "./ui.ts";
import type { Frame, Spot } from "./types.ts";

interface Card extends Tile {
  root: HTMLElement;
  x: number;
  y: number;
  shown?: string;
  source: DOMRect[];
  from?: Card;
  tags: Placed[];
  lead: number;
}
interface Placed {
  tag: Tag;
  root: HTMLElement;
  side: "left" | "right" | "foot";
  top: number;
}
interface Line extends Omit<Row, "tiles"> {
  cards: Card[];
  head: HTMLElement;
  stack: HTMLElement;
  paper?: { w: number; h: number; scale: number };
  foot: number;
  box: DOMRect;
}
export interface Actions {
  open(frame: Frame): void;
  bare(): void;
  live(): { page: string; scroll: Frame["scroll"] };
  read(page: Paper): void;
  mark(spots: (Spot & { state: string })[]): void;
  place(): DOMRect;
  inset(): { left: number; right: number };
}
const GAP = { x: 52, y: 88 };
const HEAD = 28;
const [TOP, BOTTOM] = [96, 72];
const MOST = 0.6;
const LEAST = 110;
const FULL = 300;
const PAPER = [200, 280];
const [SIDE, NEAR] = [148, 14];
const READ = 720;
const BREATH = 12;
const SVG = "http://www.w3.org/2000/svg";

export class Overview implements Stage {
  readonly root = el("div", { className: "overview", tabIndex: -1 });
  readonly corner = el("div");
  readonly #zoom = seat(this.corner, Zoom);
  readonly #world = el("div", { className: "world" });
  readonly #lines = document.createElementNS(SVG, "svg");
  readonly #rings = document.createElementNS(SVG, "svg");
  readonly #camera: Camera;
  readonly #act: Actions;
  #cards: Card[] = [];
  #rows: Line[] = [];
  #seen = "";
  #k = 1;
  #now: string | null = null;
  #filling = 0;

  constructor(act: Actions) {
    this.#act = act;
    this.#lines.classList.add("lines");
    this.#rings.classList.add("lines");
    this.root.append(this.#lines, this.#world, this.#rings);
    this.#camera = new Camera(this.root, () => this.#moved());
    this.#tools();
    this.root.addEventListener("scroll", () => this.root.scrollTo(0, 0));
    this.root.addEventListener(
      "click",
      (e) => {
        if (this.#camera.dragged && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    this.root.addEventListener("focusin", (e) => {
      const card = this.#cards.find(
        ({ root }) => e.target instanceof Node && root.contains(e.target),
      );
      if (
        card &&
        e.target instanceof Element &&
        e.target.matches(":focus-visible")
      )
        void this.#camera.glide(this.#centered(card));
    });
  }
  #tools() {
    this.#zoom.draw({ zoom: (by) => this.zoom(by) });
  }
  end() {
    this.#zoom.end();
    this.root.remove();
    this.corner.remove();
  }
  get #wide() {
    return this.root.clientWidth > 760;
  }
  #measure(row: Line) {
    row.paper = undefined;
    if (!row.spec && !row.notes.length) return;
    const tall = this.root.clientHeight - TOP - BOTTOM;
    const widths = this.#wide ? PAPER : [this.root.clientWidth - 72];
    for (const w of widths) {
      row.stack.style.width = `${w}px`;
      const h = row.stack.offsetHeight;
      const scale = this.#wide ? Math.min(1, Math.max(0.8, tall / h)) : 1;
      row.paper = { w: w * scale, h: h * scale, scale };
      if (h <= tall) return;
    }
  }
  get #cell() {
    return {
      w: Math.max(1, ...this.#cards.map(({ size }) => size.w)),
      h: Math.max(1, ...this.#cards.map(({ size }) => size.h)),
    };
  }
  #scale(z: number) {
    const { w, h } = this.#cell;
    return this.#cards.length ? Math.min(1, (Math.max(w, h) * z) / FULL) : 1;
  }
  #sheet({ paper }: Line, z: number) {
    if (!paper) return { w: 0, h: 0, k: 1 };
    const k = this.#wide ? this.#scale(z) : 1;
    return { w: paper.w * k, h: paper.h * k, k: k * paper.scale };
  }
  draw({ rows, now }: Board) {
    this.#now = now;
    // iframe は動かすと中身が消える: https://developer.chrome.com/blog/movebefore-api
    const old = new Map(this.#cards.map((card) => [card.id, card]));
    const lines = new Map(this.#rows.map((row) => [row.id, row]));
    const made = new Map<string, Card>();
    this.#rows = rows.map(({ tiles, ...row }) => {
      const kept = lines.get(row.id);
      lines.delete(row.id);
      const line: Line = {
        head: el("h2", { className: "title" }),
        stack: el("section", { className: "spec" }),
        foot: 0,
        box: new DOMRect(),
        ...kept,
        ...row,
        cards: tiles.map((tile) => {
          const had = old.get(tile.id);
          old.delete(tile.id);
          const card = Object.assign(
            had ?? { root: el("section"), x: 0, y: 0, lead: 0, tags: [] },
            { source: [], from: made.get(tile.before ?? "") },
            tile,
          );
          made.set(tile.id, card);
          this.#dress(card);
          if (!had) this.#world.append(card.root);
          return card;
        }),
      };
      line.head.textContent = tiles.length ? row.title : "";
      const open = (page: Paper, node: Element) =>
        void this.#spread(page, node);
      const written = JSON.stringify([row.spec, row.notes, row.title]);
      if (line.stack.dataset.written !== written) {
        line.stack.dataset.written = written;
        line.stack.replaceChildren(
          ...(row.spec ? [sheetOf(row.spec, open)] : []),
          ...row.notes.map((note) => noteOf({ note, at: row.title }, { open })),
        );
      }
      if (!kept) this.#world.append(line.head, line.stack);
      return line;
    });
    for (const { root } of old.values()) root.remove();
    for (const { head, stack } of lines.values()) {
      head.remove();
      stack.remove();
    }
    this.#cards = this.#rows.flatMap(({ cards }) => cards);
    const { x, y, z } = this.#camera.pose;
    const still = this.#seen === [x, y, z].join();
    this.#place();
    if (still) this.whole();
    this.#moved();
    void this.#fill();
  }
  async #fill() {
    const turn = ++this.#filling;
    const live = this.#act.live();
    let until = performance.now() + BREATH;
    for (const card of [...this.#cards].sort(
      (a, b) => Number(b.id === this.#now) - Number(a.id === this.#now),
    )) {
      const { frame, root } = card;
      const stage = root.querySelector<HTMLElement>(".stage");
      const shown = `${frame?.made} ${card.size.w}`;
      if (!frame || !stage || card.shown === shown) continue;
      stage.replaceChildren();
      show(stage, {
        ...frame,
        size: card.size,
        ...(card.id === this.#now &&
          frame.page === live.page && { scroll: live.scroll }),
      });
      card.shown = shown;
      if (performance.now() < until) continue;
      await new Promise(requestAnimationFrame);
      if (!this.root.isConnected || turn !== this.#filling) return;
      until = performance.now() + BREATH;
    }
    await new Promise(requestAnimationFrame);
    this.#aim();
  }
  #aim() {
    for (const card of this.#cards) {
      const { from } = card;
      const doc = from
        ? from.root.querySelector("iframe")?.contentDocument
        : null;
      card.source =
        from && doc
          ? card.pressed
              .flatMap((at) => find(at, doc)?.getBoundingClientRect() ?? [])
              .filter((at) => at.width && at.bottom > 0 && at.top < from.size.h)
          : [];
    }
    this.#moved();
  }

  has(id: string) {
    return this.#cards.some((x) => x.id === id);
  }
  zoom(by: number) {
    this.#camera.zoom(by);
  }
  over(id: string | null) {
    const card = this.#cards.find((x) => x.id === id);
    if (!card) return;
    const { x, y, width } = this.#act.place();
    const z = width / card.size.w;
    return { x: x - card.x * z, y: y - card.y * z, z };
  }
  start(id: string | null) {
    const { page } = this.#act.live();
    const pose = this.over(
      id ?? this.#cards.find(({ frame }) => frame?.page === page)?.id ?? null,
    );
    if (pose) this.#camera.set(pose);
    return Boolean(pose);
  }
  async into(id: string) {
    const pose = this.over(id);
    if (pose) await this.#camera.glide(pose);
  }
  #before?: ReturnType<Overview["over"]>;
  async #spread(page: Paper, node: Element) {
    const { pose } = this.#camera;
    const box = node.getBoundingClientRect();
    const { left, width } = this.#room();
    const w = Math.min(READ, width - 48);
    const by = w / box.width;
    this.#before = pose;
    await Promise.race([
      this.#camera.glide({
        x: left + (width - w) / 2 - (box.x - pose.x) * by,
        y: TOP - (box.y - pose.y) * by,
        z: pose.z * by,
      }),
      sleep(500),
    ]);
    if (this.root.isConnected) this.#act.read(page);
  }
  fold() {
    if (this.#before) void this.#camera.glide(this.#before);
    this.#before = undefined;
  }
  whole(now = false) {
    this.#before = undefined;
    this.#place();
    const { w, h } = this.#camera.size;
    if (!w) return;
    const { clientHeight } = this.root;
    const { left, width } = this.#room();
    const z = this.#cards.length ? this.#fit(w, h, width) : 1;
    const live = this.#cards.find(({ id }) => id === this.#now);
    const [free, tall] = [
      clientHeight - h * z,
      live ? clientHeight / 2 - (live.y + live.size.h / 2) * z : TOP,
    ];
    const pose = {
      x: Math.max(left + 24, left + (width - w * z) / 2),
      y:
        free > TOP + BOTTOM
          ? Math.max(TOP, (free + TOP - BOTTOM) / 2)
          : Math.min(TOP, Math.max(clientHeight - BOTTOM - h * z, tall)),
      z,
    };
    if (!this.#wide) Object.assign(pose, { x: 36, y: TOP });
    this.#seen = [pose.x, pose.y, pose.z].join();
    if (now) this.#camera.set(pose);
    else void this.#camera.glide(pose);
  }
  #room() {
    const { left, right } = this.#act.inset();
    return { left, width: this.root.clientWidth - left - right };
  }
  #fit(
    w: number,
    h: number,
    width = this.root.clientWidth - (this.#wide ? 316 : 0),
  ) {
    const cell = this.#cell;
    return Math.min(
      MOST,
      Math.max(
        LEAST / Math.max(cell.w, cell.h),
        Math.min(
          (width - 72) / w,
          this.#wide
            ? (this.root.clientHeight - TOP - BOTTOM) / h
            : Number.POSITIVE_INFINITY,
        ),
      ),
    );
  }
  #across({ box }: Line) {
    const { left, width } = this.#room();
    const tall = this.root.clientHeight - TOP - BOTTOM;
    const z = Math.min(MOST, (width - 72) / box.width, tall / box.height);
    return {
      x: left + (width - box.width * z) / 2 - box.x * z,
      y: TOP + (tall - box.height * z) / 2 - box.y * z,
      z,
    };
  }
  #centered({ size, x, y }: Card) {
    const { left, width } = this.#room();
    const z = Math.min(
      (width * 0.8) / size.w,
      (this.root.clientHeight * 0.72) / size.h,
    );
    return {
      x: left + width / 2 - (x + size.w / 2) * z,
      y: this.root.clientHeight / 2 - (y + size.h / 2) * z,
      z,
    };
  }

  #place() {
    for (const row of this.#rows) this.#measure(row);
    let z = 0.2;
    for (let i = 0; i < 8; i++) {
      if (i % 4 === 0) this.#feet(z);
      const { w, h } = this.#arrange(z);
      z = this.#cards.length ? this.#fit(w, h) : 1;
    }
    this.#feet(z);
    this.#camera.size = this.#arrange(z);
    this.#k = this.#scale(z) / z;
    this.#world.style.setProperty("--k", String(this.#k));
    for (const { root, x, y } of this.#cards)
      root.style.translate = `${x}px ${y}px`;
    for (const { root, top, side } of this.#cards.flatMap(({ tags }) => tags))
      root.style.top = side === "foot" ? "" : `${top}px`;
  }
  #feet(z: number) {
    for (const row of this.#rows)
      row.foot = Math.max(0, ...row.cards.map((card) => this.#pin(card, z)));
  }
  #pin({ root, size, tags }: Card, z: number) {
    const k = this.#scale(z);
    const foot = root.querySelector<HTMLElement>(".foot");
    for (const each of tags) {
      const box = each.tag.on?.box;
      const right = box ? size.w - box.x - box.width : 0;
      each.side = !box
        ? "foot"
        : box.x < right - size.w * 0.1
          ? "left"
          : "right";
      each.root.classList.toggle("left", each.side === "left");
      each.root.classList.toggle("right", each.side === "right");
      if (each.side === "foot") foot?.append(each.root);
      else if (each.root.parentNode === foot) root.append(each.root);
    }
    let low = 0;
    for (const side of ["left", "right"] as const) {
      const middle = ({ tag: { on } }: Placed) =>
        on
          ? Math.min(size.h, Math.max(0, on.box.y + on.box.height / 2)) * z
          : size.h * z;
      let next = 0;
      for (const each of tags
        .filter((x) => x.side === side)
        .sort((a, b) => middle(a) - middle(b))) {
        const top = Math.max(next, middle(each) - 14 * k);
        each.top = top / z;
        next = top + (each.root.offsetHeight + 6) * k;
      }
      low = Math.max(low, next - size.h * z);
    }
    if (!foot?.childElementCount) return low;
    foot.style.width = `${(size.w * z) / k}px`;
    low = Math.max(low, (foot.offsetHeight + 8) * k);
    foot.style.width = "";
    return low;
  }
  #arrange(z: number) {
    const [cell, wide] = [this.#cell, this.#wide];
    const [gapX, gapY] = [GAP.x / z, GAP.y / z];
    const sheets = this.#rows.map((row) => this.#sheet(row, z));
    const side = Math.max(
      ...sheets.map(({ w }, i) => (this.#rows[i]?.column ? 0 : w / z)),
    );
    const left = side && wide ? side + gapX : 0;
    const spare = (column: number, to: "left" | "right") =>
      this.#rows.some((row) =>
        row.cards[column - row.column]?.tags.some((x) => x.side === to),
      )
        ? ((SIDE + NEAR) * this.#scale(z)) / z
        : 0;
    const count = Math.max(
      ...this.#rows.map((row) => row.column + row.cards.length),
    );
    const at: number[] = [];
    for (let i = 0; i <= count; i++)
      at.push(
        (at[i - 1] ?? left - cell.w - gapX) +
          cell.w +
          gapX +
          (i ? spare(i - 1, "right") : 0) +
          spare(i, "left"),
      );
    let [y, right, low, end] = [0, 0, 0, 0];
    for (const [i, row] of this.#rows.entries()) {
      const sheet = sheets[i] ?? { w: 0, h: 0, k: 1 };
      const [w, h] = [sheet.w / z, sheet.h / z];
      const x = at[row.column] ?? left;
      const lead = spare(row.column, "left");
      if (w && !row.column) y = Math.max(y, low);
      const from = wide && w ? x - lead - gapX - w : wide ? x : 0;
      row.stack.style.translate = `${from}px ${y}px`;
      row.stack.style.scale = String(sheet.k / z);
      const top = y;
      if (w && !wide) y += h + (row.cards.length ? gapY : 0);
      row.head.style.translate = `${x}px ${y}px`;
      for (const [n, card] of row.cards.entries())
        Object.assign(card, {
          x: at[row.column + n],
          y,
          lead: spare(row.column + n, "left"),
        });
      const last = row.cards.at(-1);
      const edge = last
        ? last.x + cell.w + spare(row.column + row.cards.length - 1, "right")
        : from + w;
      right = Math.max(right, edge);
      if (w && wide && !row.column) low = y + h + gapY / 2;
      const tall = Math.max(
        row.cards.length ? cell.h + row.foot / z : 0,
        w && wide && row.column ? h : 0,
      );
      const start = row.spec && last ? x - lead : from;
      row.box = new DOMRect(
        start,
        top,
        edge - start,
        Math.max(y + tall, wide ? top + h : 0) - top,
      );
      end = y + tall;
      y = end + gapY;
    }
    const page = (this.root.clientHeight - TOP - BOTTOM) / z;
    return { w: right, h: Math.max(end, Math.min(low - gapY / 2, page)) };
  }

  #dress(card: Card) {
    const { root, id, size, frame, label, todo, wrong, notes } = card;
    const act = this.#act;
    root.className = [
      "card",
      id === this.#now ? "now" : "",
      wrong ? "wrong" : "",
      frame ? "" : "bare",
    ]
      .filter(Boolean)
      .join(" ");
    root.style.setProperty("--w", `${size.w}px`);
    root.style.setProperty("--h", `${size.h}px`);
    root.dataset.id = id;
    const stage =
      root.querySelector(".stage") ?? el("div", { className: "stage" });
    if (!stage.parentNode) root.append(stage);
    for (const node of [...root.children]) if (node !== stage) node.remove();
    root.prepend(el("header", { title: label }, label));
    if (!frame) root.append(el("p", { className: "blank" }, todo ? label : ""));
    root.append(
      button({ className: "face", ariaLabel: `Open ${label}` }, () => {
        if (frame) act.open(frame);
        else act.bare();
      }),
    );
    const seats = notes.map((tag) =>
      el(
        "div",
        {},
        noteOf(
          { note: tag, at: label },
          {
            open: (page, node) => void this.#spread(page, node),
            mark: (here) =>
              act.mark(
                here && tag.on
                  ? [{ page: "", at: tag.on.at, label: tag.text, state: id }]
                  : [],
              ),
          },
        ),
      ),
    );
    card.tags = notes.map((tag, i) => ({
      tag,
      root: seats[i] as HTMLElement,
      side: "foot",
      top: 0,
    }));
    if (notes.length) root.append(el("div", { className: "foot" }, ...seats));
    if (wrong) root.append(el("p", { className: "why tag" }, wrong));
  }

  #moved() {
    const { x, y, z } = this.#camera.pose;
    this.#world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    this.#world.style.setProperty("--z", String(z));
    this.#lines.replaceChildren(
      ...this.#cards.flatMap((card) => this.#line(card)),
    );
    this.#rings.replaceChildren(
      ...this.#cards.flatMap((card) => [
        ...this.#ring(card),
        ...this.#ties(card),
      ]),
    );
  }
  #line({ size, todo, x, y, source, from, lead }: Card): SVGElement[] {
    if (!from) return [];
    const { pose } = this.#camera;
    const at = (px: number, py: number): Point => [
      px * pose.z + pose.x,
      py * pose.z + pose.y,
    ];
    const [bx, by] = at(x, y + size.h / 2);
    const last = source.at(-1);
    const [ax, ay] = at(
      from.x + from.size.w,
      from.y +
        (last
          ? Math.min(from.size.h, Math.max(0, (last.top + last.bottom) / 2))
          : from.size.h / 2),
    );
    const lane = bx - 24 - lead * pose.z;
    const end: Point[] = [
      [lane, by],
      [bx - 7, by],
    ];
    const way: Point[] = [[ax, ay], [lane, ay], ...end];
    return [
      draw("path", { class: `line${todo ? " dashed" : ""}`, d: rounded(way) }),
      draw("path", { class: "tip", d: `M${bx - 1},${by} l-8,-4.5 v9 z` }),
    ];
  }
  #ties(card: Card): SVGElement[] {
    const { pose } = this.#camera;
    const k = this.#k * pose.z;
    const frame = this.#onScreen(
      card,
      new DOMRect(0, 0, card.size.w, card.size.h),
    );
    return card.tags.flatMap(({ tag: { on, must }, side, top }) => {
      if (!on) return [];
      const { left, right, y, height } = this.#onScreen(
        card,
        clipped(DOMRect.fromRect(on.box), card.size),
      );
      const way = side === "left" ? -1 : 1;
      const [from, edge] = way < 0 ? [left, frame.left] : [right, frame.right];
      const [middle, end] = [y + height / 2, frame.top + top * pose.z + 14 * k];
      const look = must ? "tie must" : "tie";
      return [
        draw("path", {
          class: look,
          d: `M${from},${middle} H${edge + way * 4 * k} L${edge + way * 11 * k},${end} H${edge + way * NEAR * k}`,
        }),
        draw("circle", { class: look, cx: from, cy: middle, r: 2.5 }),
      ];
    });
  }
  #ring({ source, from }: Card): SVGElement[] {
    if (!from) return [];
    return source.map((box) => {
      const { x, y, width, height } = this.#onScreen(from, box);
      return draw("rect", {
        class: "ring",
        x: x - 3,
        y: y - 3,
        width: width + 6,
        height: height + 6,
        rx: 5,
      });
    });
  }

  pick(x: number, y: number): Hit | null {
    const { pose } = this.#camera;
    const at = (card: Card, above = 0) => {
      const { left, top, right, bottom } = this.#onScreen(
        card,
        new DOMRect(0, 0, card.size.w, card.size.h),
      );
      return x >= left && x <= right && y >= top - above && y <= bottom;
    };
    const said = this.#sentences().findLast((node) =>
      covers(node.getBoundingClientRect(), x, y),
    );
    if (said) return this.#quote(said);
    const card = this.#cards.findLast((each) => at(each));
    for (const each of this.#cards)
      for (const { root, tag } of each.tags) {
        const box = root.getBoundingClientRect();
        if (covers(box, x, y))
          return {
            ...this.#screen(each),
            spot: {
              page: each.frame?.page ?? "",
              at: tag.on?.at ?? [],
              label: tag.text,
            },
            box,
          };
      }
    const titled = card
      ? undefined
      : this.#cards.findLast((each) => at(each, HEAD));
    if (titled) return this.#screen(titled);
    if (!card) return null;
    const doc = card.root.querySelector("iframe")?.contentDocument;
    if (!doc) return this.#screen(card);
    const node = hitIn(
      doc,
      (x - pose.x) / pose.z - card.x,
      (y - pose.y) / pose.z - card.y,
    );
    return node && this.#hit(card, node);
  }
  #sentences() {
    return [
      ...this.#world.querySelectorAll(
        ".spec .prose > :not(ul, ol, table), .spec .prose :is(li, tr)",
      ),
    ];
  }
  #quote(node: Element): Hit {
    const text = textOf(node);
    return {
      spot: { page: "", at: [], label: text },
      state: null,
      html: "",
      text,
      look: {
        name: "Spec",
        size: "",
        margin: [0, 0, 0, 0],
        padding: [0, 0, 0, 0],
      },
      scale: this.#camera.pose.z,
      box: node.getBoundingClientRect(),
    };
  }
  #hit(card: Card, node: Element): Hit {
    return {
      ...spotOf(node, card.frame?.page ?? ""),
      locator: locatorOf(node),
      state: card.id,
      scale: this.#camera.pose.z,
      box: this.#onScreen(
        card,
        clipped(node.getBoundingClientRect(), card.size),
      ),
    };
  }
  #screen(card: Card): Hit {
    const { id, label, size, frame } = card;
    return {
      spot: { page: frame?.page ?? "", at: [], label },
      state: id,
      html: "",
      text: "",
      look: {
        name: label,
        size: "",
        margin: [0, 0, 0, 0],
        padding: [0, 0, 0, 0],
      },
      scale: this.#camera.pose.z,
      box: this.#onScreen(card, new DOMRect(0, 0, size.w, size.h)),
    };
  }
  sweep(area: DOMRect): Hit[] {
    const { pose } = this.#camera;
    const said = this.#sentences().filter((node) => {
      const box = node.getBoundingClientRect();
      return (
        covers(area, box.left, box.top) && covers(area, box.right, box.bottom)
      );
    });
    if (said.length) return said.map((node) => this.#quote(node));
    return this.#cards.flatMap((card) => {
      const doc = card.root.querySelector("iframe")?.contentDocument;
      const inner = clipped(
        new DOMRect(
          (area.x - pose.x) / pose.z - card.x,
          (area.y - pose.y) / pose.z - card.y,
          area.width / pose.z,
          area.height / pose.z,
        ),
        card.size,
      );
      if (inner.width <= 0 || inner.height <= 0) return [];
      if (inner.width >= card.size.w && inner.height >= card.size.h)
        return [this.#screen(card)];
      return doc ? within(doc, inner).map((node) => this.#hit(card, node)) : [];
    });
  }
  boxes(spot: Spot, state?: string | null) {
    const only = state ? this.#cards.filter(({ id }) => id === state) : [];
    if (!spot.at.length && !state)
      return this.#sentences()
        .filter((node) => textOf(node) === spot.label)
        .slice(0, 1)
        .map((node) => node.getBoundingClientRect());
    if (!spot.at.length)
      return only.map((card) =>
        this.#onScreen(card, new DOMRect(0, 0, card.size.w, card.size.h)),
      );
    return (only.length ? only : this.#cards).flatMap((card) => {
      const box = this.#has(card, spot)?.getBoundingClientRect();
      const { w, h } = card.size;
      if (
        !box ||
        box.bottom < 8 ||
        box.top > h - 8 ||
        box.right < 0 ||
        box.left > w
      )
        return only.length
          ? [this.#onScreen(card, new DOMRect(w - 40, 40))]
          : [];
      return [this.#onScreen(card, clipped(box, card.size))];
    });
  }
  #onScreen({ x, y }: Card, box: DOMRect) {
    const { pose } = this.#camera;
    return new DOMRect(
      (x + box.x) * pose.z + pose.x,
      (y + box.y) * pose.z + pose.y,
      box.width * pose.z,
      box.height * pose.z,
    );
  }
  #has({ frame, root }: Card, spot: Spot) {
    const doc =
      (!spot.page || frame?.page === spot.page) &&
      root.querySelector("iframe")?.contentDocument;
    const node = doc ? find(spot.at, doc) : null;
    return node?.getBoundingClientRect().width ? node : null;
  }
  bring(spot: Spot, state?: string | null) {
    const only = state && this.#cards.find(({ id }) => id === state);
    const cards = only
      ? [only]
      : this.#cards.filter((card) => this.#has(card, spot));
    for (const card of cards) {
      const node = this.#has(card, spot);
      const box = node?.getBoundingClientRect();
      if (
        box &&
        (box.top < 0 || (box.bottom > card.size.h && box.height < card.size.h))
      )
        node?.scrollIntoView({ block: "center", behavior: "instant" });
    }
    this.#aim();
    if (cards[0]) void this.#camera.glide(this.#centered(cards[0]));
  }
  one(id: string) {
    const card = this.#cards.find((x) => x.id === id);
    const row = this.#rows.find((x) => x.id === id);
    this.#before = undefined;
    if (card) void this.#camera.glide(this.#centered(card));
    else if (row) void this.#camera.glide(this.#across(row));
  }
  wheel(e: WheelEvent) {
    this.root.dispatchEvent(new WheelEvent("wheel", e));
  }
}

type Point = [x: number, y: number];
const rounded = (points: Point[]) =>
  points
    .map(([x, y], i) => {
      const [before, after] = [points[i - 1], points[i + 1]];
      if (!before) return `M${x},${y}`;
      if (!after) return `L${x},${y}`;
      const toward = ([px, py]: Point) => {
        const far = Math.hypot(px - x, py - y) || 1;
        const r = Math.min(10, far / 2) / far;
        return `${x + (px - x) * r},${y + (py - y) * r}`;
      };
      return `L${toward(before)} Q${x},${y} ${toward(after)}`;
    })
    .join(" ");
const covers = ({ left, top, right, bottom }: DOMRect, x: number, y: number) =>
  x >= left && x <= right && y >= top && y <= bottom;
const clipped = (
  { left, top, right, bottom }: DOMRect,
  { w, h }: { w: number; h: number },
) => {
  const [x, y] = [Math.max(0, left), Math.max(0, top)];
  return new DOMRect(x, y, Math.min(w, right) - x, Math.min(h, bottom) - y);
};
const draw = (tag: string, attributes: Record<string, string | number>) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes))
    node.setAttribute(k, String(v));
  return node;
};
