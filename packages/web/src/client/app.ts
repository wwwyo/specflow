import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import { alike, type Device, type Task } from "./device.ts";
import {
  el,
  find,
  front,
  hitIn,
  reopen,
  sleep,
  spotOf,
  TAG,
  within,
} from "./dom.ts";
import {
  flowsOf,
  type Paper,
  paperOf,
  placeOf,
  sceneId,
  shown,
  specOf,
  titlesTo,
  wayTo,
} from "./flows.ts";
import { locatorOf } from "./locate.ts";
import { namesOf, refOf } from "../../../cli/src/ref.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel, Side } from "./panel.tsx";
import { Pointing, type Hit, type Stage } from "./pointing.tsx";
import { run } from "./run.ts";
import { SIZES } from "./settings.ts";
import { scrolled, show } from "./snapshot.ts";
import {
  frames,
  get,
  judge,
  marks,
  prune,
  put,
  verdicts,
  width,
} from "./store.ts";
import { wear } from "./theme.ts";
import { Right, type Look, type Sheet } from "./right.tsx";
import { seat, themed } from "./react.tsx";
import { Bar } from "./tools.tsx";
import css from "./style.css?inline";
import { keepFiltersIn } from "@scryflow/ui/glass";
import { createToaster, Toasts } from "@scryflow/ui/toast";
import parts from "../../.parts/shadow.css?inline";
import type { Comment, Feature, Flow, Frame, Mode, Verdict } from "./types.ts";

export function begin() {
  const host = document.createElement(TAG);
  const shadow = host.attachShadow({ mode: "open" });
  const shell = el("div");

  const mark = marks.get("restore");
  const restore = mark?.url === location.href ? mark : null;
  marks.set("restore", null);
  if (!restore) marks.set("now", null);
  const frame = restore ? get(restore.id) : Promise.resolve(undefined);

  const keyed = (e: KeyboardEvent) => {
    const stop = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const [first] = e.composedPath();
    const typing =
      first instanceof HTMLElement && first.matches("input, textarea, select");
    if (e.key === "Escape") {
      if (setting) return;
      const back = pointing.back();
      if (!back && !reading && !overview) return;
      stop();
      if (back) return;
      if (reading) shut();
      else close();
      return;
    }
    const zoom =
      overview && !typing && !e.metaKey && !e.ctrlKey
        ? { "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 }[e.key]
        : undefined;
    if (zoom !== undefined) {
      stop();
      if (zoom) overview?.zoom(zoom);
      else overview?.whole();
      return;
    }
    const asked = shortcut(e);
    if (!asked) return;
    stop();
    if (page.restoring || device?.busy) return;
    if (asked === "comment") pointing.turn(!pointing.on);
    else if (asked === "panel") fold();
    else if (overview) close();
    else void look();
  };
  window.addEventListener("keydown", keyed, true);
  for (const type of [
    "pointerdown",
    "mousedown",
    "pointerup",
    "mouseup",
    "click",
    "keydown",
    "keyup",
    "input",
    "change",
  ])
    host.addEventListener(type, (e) => e.stopPropagation());
  shell.addEventListener("mousedown", (e) => {
    if (e.target instanceof Element && !e.target.closest(".modes, .corner"))
      e.preventDefault();
  });

  const page = new Page(restore && { storages: restore.storages, frame });
  let overview: Overview | null = null;
  const toaster = createToaster({ duration: 2400 });
  let judged = new Map<string, Verdict>();
  let running: string | null = null;

  const mode = (): Mode => marks.get("mode") ?? "requirements";
  function turn(to: Mode) {
    marks.set("mode", to);
    pointing.close();
    void draw();
  }
  const wide = () => innerWidth > 760;
  const opened = () => marks.get("board") ?? (wide() && Boolean(overview));
  const widthOf = (selector: string) =>
    shell.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0;
  const inset = () => ({
    left: wide() && opened() ? widthOf(".side.open") + 12 : 0,
    right:
      wide() && (filing || (pointing.on && files.comments.length))
        ? widthOf(".side.right") + 12
        : 0,
  });
  const NARROW = 264;
  const most = () => Math.max(NARROW, Math.min(640, innerWidth * 0.6));
  const sideWidth = () => Math.min(most(), Math.max(NARROW, width.get()));
  function widen(to: number) {
    width.set(Math.round(Math.min(most(), Math.max(NARROW, to))));
    render();
  }
  let filing = false;
  let reading: Sheet | null = null;
  let from = "";
  let wanted: string | null = null;
  async function peruse(path: string) {
    wanted = path;
    const text = await files.read(path);
    if (wanted !== path) return;
    if (text === null) {
      shut();
      return;
    }
    reading = { name: path, path, text };
    render();
  }
  function shut() {
    wanted = reading = null;
    overview?.fold();
    render();
  }
  function file(on: boolean) {
    if (on && pointing.on) pointing.turn(false);
    filing = on;
    if (on) render();
    else shut();
  }

  function fold() {
    marks.set("board", !opened());
    render();
  }

  let device: {
    root: HTMLElement;
    seat: Device;
    task: Task;
    busy: boolean;
  } | null = null;
  const sized = () => {
    const name = marks.get("size");
    return name && SIZES[name];
  };
  const place = () => {
    const size = sized();
    if (!size) return new DOMRect(0, 0, innerWidth, innerHeight);
    const [w, h] = [innerWidth - 20, innerHeight - 76];
    const z = Math.min(1, w / size.w, h / size.h);
    return new DOMRect(
      (innerWidth - size.w * z) / 2,
      10 + (h - size.h * z) / 2,
      size.w * z,
      size.h * z,
    );
  };
  const inside = () => {
    const { x, y, width } = place();
    const page = device?.seat.contentWindow ?? window;
    return {
      page,
      doc: page.document,
      at: page.location.pathname,
      z: width / (sized()?.w ?? innerWidth),
      x,
      y,
    };
  };
  function fit() {
    const size = sized();
    if (!device || !size) return;
    const { x, y, z } = inside();
    Object.assign(device.root.style, {
      width: `${size.w}px`,
      height: `${size.h}px`,
      transform: `translate(${x}px, ${y}px) scale(${z})`,
    });
  }
  addEventListener("resize", fit);
  function enter(url: string, to?: Frame) {
    device?.root.parentElement?.remove();
    const seat: Device = el("iframe", { title: "App" });
    const cover = el("div", { className: "cover" });
    const root = el("div", { className: "device" }, seat, cover);
    const task: Task = {
      restore: to,
      keyed,
      opened: (skipped, same) => {
        cover.remove();
        if (mine.busy) told(skipped, same);
        mine.busy = false;
        const { href } = inside().page.location;
        if (device === mine) history.replaceState(null, "", href);
      },
    };
    const mine = { root, seat, task, busy: true };
    device = mine;
    seat.scryflowTask = task;
    seat.src = url;
    shadow.insertBefore(
      el("div", { className: "ground" }, root),
      overview?.root ?? shell,
    );
    fit();
    if (to) show(cover, { ...to, size: sized() ?? to.size });
  }
  async function touched() {
    const now = await get(marks.get("now") ?? "");
    return now?.page === inside().at ? now : undefined;
  }
  async function leave() {
    if (setting) marks.set("setting", true);
    const to = await touched();
    if (to) open(to);
    else {
      history.replaceState(null, "", inside().page.location.href);
      reopen();
    }
  }
  async function change(look: Partial<Look>) {
    if (look.theme !== undefined) {
      marks.set("theme", look.theme);
      wear(look.theme);
      themed();
      device?.task.wear?.(look.theme);
    }
    if (look.size !== undefined) {
      marks.set("size", look.size);
      if (look.size) {
        const { href } = inside().page.location;
        const to = await touched();
        enter(to?.opened ?? href, to);
      } else if (!overview) await leave();
    }
    await draw();
    if (overview) {
      if (look.size !== undefined) overview.whole();
      await flow();
    }
  }

  const onScreen = (box: DOMRect) => {
    const { x, y, z } = inside();
    return new DOMRect(
      box.x * z + x,
      box.y * z + y,
      box.width * z,
      box.height * z,
    );
  };
  const hit = (node: Element): Hit => ({
    ...spotOf(node, inside().at),
    locator: locatorOf(node),
    state: marks.get("now"),
    scale: inside().z,
    box: onScreen(node.getBoundingClientRect()),
  });
  const live: Stage = {
    pick: (x, y) => {
      const to = inside();
      const node = hitIn(to.doc, (x - to.x) / to.z, (y - to.y) / to.z);
      return node && hit(node);
    },
    sweep: (area) => {
      const { doc, x, y, z } = inside();
      return within(
        doc,
        new DOMRect(
          (area.x - x) / z,
          (area.y - y) / z,
          area.width / z,
          area.height / z,
        ),
      ).map(hit);
    },
    boxes: (spot, state) => {
      if (!spot.at.length)
        return state && state === marks.get("now") ? [place()] : [];
      const { doc, at } = inside();
      const node = spot.page === at ? find(spot.at, doc) : null;
      const box =
        node?.checkVisibility() && onScreen(node.getBoundingClientRect());
      const { top, bottom } = place();
      return box && box.width && box.bottom > top && box.top < bottom
        ? [box]
        : [];
    },
  };
  const files = new Files((fresh) => {
    render();
    if (fresh && reading?.path) void peruse(reading.path);
    else if (fresh && reading) {
      const feature = chosen();
      reading = (feature && papersIn(feature).get(from)) ?? null;
      if (!reading) shut();
    }
    if (overview && fresh) void draw().then(() => flow());
  });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.comments,
    blank: () => Boolean(overview),
    where: (place) => {
      const at = placeOf(files.features, place?.state ?? null);
      if (at) return { ref: refOf(titlesTo(at)), file: at.flow.file };
      const feature =
        !place?.state && (overview || place?.page === "")
          ? chosen()
          : undefined;
      const label = place?.label;
      const picked = feature?.flows.find(({ id }) => id === panel.flow);
      const flow =
        !label || picked?.name === label
          ? picked
          : feature?.flows.find(
              ({ name, notes }) =>
                name === label ||
                notes.some(({ text }) => text.includes(label)),
            );
      const file = (flow ?? feature?.flows[0])?.file;
      return feature && file
        ? { ref: refOf([feature.title, ...(flow?.path ?? [])]), file }
        : {};
    },
    attach: (file) => files.attach(file),
    send: (change) => files.comment(change),
    turned: () => {
      host.toggleAttribute("data-pointing", pointing.on);
      if (pointing.on) file(false);
      else render();
    },
    wheel: (e) => {
      if (overview) overview.wheel(e);
      else
        inside().page.scrollBy({
          left: e.deltaX,
          top: e.deltaY,
          behavior: "instant",
        });
    },
  });
  const featureOf = (flow?: string) =>
    files.features.find(({ flows }) => flows.some(({ id }) => id === flow));
  const papersIn = (feature: Feature) =>
    new Map<string, Paper | undefined>([
      ["", specOf(feature)],
      ...feature.flows.flatMap(({ id, name, notes, screens }) =>
        [{ title: name, notes }, ...screens].flatMap((x, k) =>
          x.notes.map((note, n): [string, Paper] => [
            [id, k, n].join("#"),
            paperOf(note, x.title),
          ]),
        ),
      ),
    ]);
  const panel: Panel = new Panel({
    files,
    mode,
    turn,
    fold,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    spec: () => {
      const flow = panel.feature ? current() : undefined;
      const feature = chosen();
      if (overview || mode() === "tests" || !flow || !feature)
        return { notes: [] };
      const now = marks.get("now") ?? "";
      const { title = "", notes = [] } =
        wayTo(flow).find(({ id }) => id === now)?.screen ?? {};
      return {
        notes: [
          ...notes.map((note) => ({
            note,
            at: title,
            screen: now,
          })),
          ...flow.notes.map((note) => ({ note, at: flow.name })),
        ],
        page: specOf(feature),
      };
    },
    about: (label, node, state) => {
      if (pointing.on) pointing.about(label, node, state);
    },
    run: (ids) => void flow(ids),
    draw: render,
    show: async (id) => {
      if (!overview) {
        await look(id);
        return;
      }
      wanted = reading = null;
      await draw();
      if (id) overview.one(id);
      else overview.whole();
    },
  });
  shadow.append(
    el(
      "style",
      {},
      `@layer properties, ui-sdk, theme, base, legacy, components, utilities;\n${parts}\n@layer legacy {\n${css}\n}`,
    ),
    shell,
    pointing.root,
  );
  keepFiltersIn(shadow);
  const bar = el("div", { className: "modes" });
  const tools = seat(bar, Bar);
  const left = el("div", { className: "wrap" });
  const side = seat(left, Side);
  const right = el("div", { className: "wrap" });
  const panels = seat(right, Right);
  const notices = el("div", { className: "wrap" });
  shell.append(left, right, bar, notices);
  seat(notices, Toasts).draw({ toaster });

  function chosen() {
    const all = shown(files.features, mode());
    const id =
      panel.feature ?? placeOf(files.features, marks.get("now"))?.feature.id;
    return all.find((x) => x.id === id) ?? all[0];
  }
  function current() {
    const flows = chosen()?.flows ?? [];
    const through = flows.filter((x) =>
      wayTo(x).some(({ id }) => id === marks.get("now")),
    );
    return (
      through.find(({ id }) => id === panel.flow) ?? through[0] ?? flows[0]
    );
  }
  async function read(comment: Comment, row: DOMRect) {
    const [first] = comment.elements;
    const at = overview && placeOf(files.features, first?.state ?? null);
    if (at && first?.state && !overview?.has(first.state)) {
      panel.choose(at.flow.id);
      await draw();
    }
    const near = files.features.filter(
      ({ file, flows }) =>
        file === comment.file || flows.some((x) => x.file === comment.file),
    );
    const about =
      near.find(
        ({ title }) => title === (comment.ref && namesOf(comment.ref)[0]),
      ) ?? near[0];
    if (first && !first.at.length && !first.state && about)
      if (chosen()?.id !== about.id) {
        panel.choose(about.id);
        await draw();
        overview?.whole();
      }
    if (first && overview) overview.bring(first, first.state);
    else if (first)
      find(first.at, inside().doc)?.scrollIntoView({
        block: "center",
        behavior: "instant",
      });
    pointing.read(comment, row);
  }

  function open(to: Frame) {
    if (sized()) {
      marks.set("now", to.id);
      enter(to.opened, to);
      close();
      return;
    }
    marks.set("restore", { id: to.id, url: to.opened, storages: to.storages });
    marks.set("now", to.id);
    history.replaceState(null, "", to.opened);
    reopen();
  }
  let round = 0;
  const free = async () => {
    while (!overview || pointing.busy) await sleep(100);
  };
  async function flow(asked?: string[]) {
    if (files.wrong) return;
    const mine = ++round;
    const all = flowsOf(files.features);
    await prune(
      new Set(all.flatMap((x) => x.screens.map((_, k) => sceneId(x, k)))),
      new Set(all.map((x) => x.id)),
    );
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    const size = sized() ?? { w: innerWidth, h: innerHeight };
    const look = [marks.get("size"), marks.get("theme")].join();
    const stale = asked
      ? all.filter((x) => asked.includes(x.id))
      : all.filter((x) => judged.get(x.id)?.of !== x.of + look);
    const seen = ({ id }: Flow) => featureOf(id)?.id === panel.feature;
    stale.sort((a, b) => Number(seen(b)) - Number(seen(a)));
    for (const each of stale) {
      const { id, of } = each;
      if (mine !== round) return;
      running = id;
      render();
      const verdict: Verdict = {
        id,
        of: of + look,
        made: Date.now(),
        wrong: await run(
          shadow,
          wayTo(each),
          size,
          Boolean(asked),
          free,
          async (scene, shot) => {
            if (mine === round) await put({ ...shot, id: scene });
          },
        ),
      };
      if (mine !== round) return;
      await judge(verdict);
      await draw();
    }
    if (mine !== round) return;
    running = null;
    render();
  }

  async function draw() {
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    if (overview) {
      const shots = new Map((await frames()).map((x) => [x.id, x]));
      const [feature, tests] = [chosen(), mode() === "tests"];
      if (feature)
        overview?.draw(
          boardOf(
            feature,
            shots,
            tests ? judged : new Map(),
            marks.get("now"),
            sized(),
            !tests,
          ),
        );
    }
    render();
  }
  async function look(id?: string) {
    await files.ready;
    if (overview) return;
    overview = new Overview({
      open: async (to) => {
        await overview?.into(to.id);
        if (to.id === marks.get("now")) close();
        else open(to);
      },
      bare: unbuilt,
      live: () => ({
        page: inside().at,
        scroll: device ? (device.task.scrolled?.() ?? []) : scrolled(),
      }),
      place,
      read: (page) => {
        if (page.path) {
          void peruse(page.path);
          return;
        }
        const feature = chosen();
        const same = [...(feature ? papersIn(feature) : [])].find(
          ([, x]) =>
            x?.name === page.name &&
            x.title === page.title &&
            x.text === page.text,
        );
        from = same?.[0] ?? "";
        reading = page;
        render();
      },
      mark: (spots) => {
        pointing.lit = spots;
      },
      inset,
    });
    if (marks.get("board") === null && wide()) marks.set("board", true);
    shadow.insertBefore(overview.root, shell);
    shadow.append(overview.corner);
    overview.root.focus({ preventScroll: true });
    render();
    const first = chosen();
    if (first && first.id !== panel.feature) panel.choose(first.id);
    await draw();
    const began = overview.start(marks.get("now"));
    if (id) overview.one(id);
    else overview.whole(!began);
    await flow();
  }
  function close() {
    if (device && !sized()) {
      void leave();
      return;
    }
    overview?.end();
    overview = null;
    wanted = reading = null;
    pointing.close();
    render();
  }

  const reset = marks.get("setting") ?? false;
  marks.set("setting", null);
  let setting = reset;
  function told(skipped: number, same: boolean) {
    if (skipped) say(`${skipped} step(s) couldn’t be replayed`);
    else if (!same) say("This screen has changed since the last run");
  }
  const unbuilt = () => say("This screen isn’t built yet");
  function say(text: string) {
    toaster.dismiss();
    toaster(text);
  }
  function render() {
    host.style.colorScheme = marks.get("theme") ?? "";
    tools.draw({
      commenting: pointing.on,
      overview: Boolean(overview),
      comment: () => pointing.turn(!pointing.on),
      look: () => {
        if (overview) close();
        else void look();
      },
    });
    const board = opened();
    host.toggleAttribute("data-reading", Boolean(reading));
    host.toggleAttribute("data-board", board);
    host.toggleAttribute(
      "data-right",
      filing || (pointing.on && files.comments.length > 0),
    );
    host.style.setProperty("--wide", `${sideWidth()}px`);
    side.draw({
      panel,
      open: board,
      width: sideWidth(),
      least: NARROW,
      most: most(),
      widen,
    });
    panels.draw({
      comments: pointing.on && files.comments.length ? files.comments : null,
      read: (note, row) => void read(note, row),
      files: filing
        ? {
            paths: files.paths,
            pick: (path) => {
              if (innerWidth <= 1100) filing = false;
              void peruse(path);
            },
          }
        : null,
      reading,
      shut,
      file,
      look: { size: marks.get("size"), theme: marks.get("theme") },
      change: (look) => void change(look),
      setting: reset,
      turned: (open, details) => {
        if (
          details.reason === "focus-out" &&
          shadow.activeElement?.matches(".seat")
        )
          details.cancel();
        else setting = open;
      },
    });
  }

  async function start() {
    const stay = () => {
      front(host);
      requestAnimationFrame(stay);
    };
    stay();
    if (sized()) enter(location.href);
    render();
    const cover = el("div", { className: "cover" });
    if (restore) shadow.append(cover);
    const to = await frame;
    if (to) show(cover, to);
    const skipped = await page.replay();
    if (to) {
      const same = to.size.w === innerWidth && to.size.h === innerHeight;
      for (let i = 0; i < 10 && same && !alike(to); i++) await sleep(50);
      told(skipped, !same || alike(to));
    }
    cover.remove();
    render();
  }
  async function flows() {
    await files.ready;
    const at = placeOf(files.features, marks.get("now"));
    if (at) panel.choose(at.flow.id);
    await draw();
  }
  void start();
  void flows();
}
