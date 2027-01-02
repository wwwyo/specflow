import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  cp,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { scryflow } from "scryflow/vite";
import type { FlowResult } from "../../cli/src/kit.ts";
import type { Rendered } from "../../cli/src/render.ts";
import { createServer, type Plugin, type ViteDevServer } from "vite";

const example = join(import.meta.dir, "../../../examples/web");
let [root, server, browser, page] = [] as unknown as [
  string,
  ViteDevServer,
  Browser,
  Page,
];

async function copied() {
  const to = await mkdtemp(join(tmpdir(), "scryflow-"));
  await cp(example, to, {
    recursive: true,
    filter: (from) => !/\.scryflow|node_modules/.test(from),
  });
  await symlink(join(example, "node_modules"), join(to, "node_modules"));
  return to;
}
async function served(from: string, plugin: Plugin) {
  const made = await createServer({
    root: from,
    configFile: false,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [plugin],
  });
  return made.listen();
}
const VIEW = { viewport: { width: 1280, height: 800 } };
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];

beforeAll(async () => {
  root = await copied();
  server = await served(root, scryflow());
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] }
      : { channel: "chrome" },
  );
  page = await browser.newPage(VIEW);
  page.setDefaultTimeout(10_000);
}, 30_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

const SLOW = { timeout: 10_000 };
const press = (name: string) =>
  page.getByRole("button", { name, exact: true }).click();

async function scry(...args: string[]) {
  const run = Bun.spawn(
    ["node", join(import.meta.dir, "../dist/cli.js"), ...args],
    { env: { ...process.env }, stdout: "pipe", stderr: "pipe" },
  );
  const [out, err, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  return { out, err, code };
}
const ran = (...args: string[]) => scry("run", ...args);
const cli = async (...args: string[]) => {
  const run = Bun.spawn(
    ["node", join(import.meta.dir, "../dist/cli.js"), ...args, "--root", root],
    { env: { ...process.env }, stdout: "pipe" },
  );
  expect(await run.exited).toBe(0);
  return new Response(run.stdout).text();
};
const comment = async (text: string) => {
  const all: {
    id: string;
    body: string;
    attachments: { path: string }[];
  }[] = JSON.parse(await cli("comments", "--json"));
  return all.find((x) => x.body === text);
};

test("spec のフローを全部並べ、仕様と note を画面の周りと左の欄に出す", async () => {
  await page.goto(server.resolvedUrls?.local[0] ?? "");
  await press("Overview");
  await page.locator(".spec").getByText("売り場で片手で使う").waitFor();
  expect(await page.getByText("shopping.md").count()).toBe(1);

  await expect.poll(() => page.locator(".stage iframe").count(), SLOW).toBe(5);
  const wide = async (what: string) =>
    (await page.locator(what).first().boundingBox())?.width ?? 0;
  expect(await wide(".spec")).toBeLessThanOrEqual(
    (await wide(".stage")) * 0.7 + 1,
  );
  await page
    .locator(".card > :is(.left, .right) .must")
    .getByText("開いたら、名前の欄だけが出る")
    .waitFor();
  const foot = page.locator(".foot .note");
  await foot.getByText("名前だけで足せる").waitFor();
  await foot.getByRole("heading", { name: "足し方" }).waitFor();
  await press("Open shopping.md");
  const wideOpen = page
    .getByRole("region", { name: "specs/shopping.md" })
    .first();
  await wideOpen.getByText("買う物を1つも忘れない").waitFor();
  await page.keyboard.press("Escape");
  await wideOpen.waitFor({ state: "detached" });
  await press("Open shopping.md");
  await wideOpen.waitFor();
  await press("Back to app");
  await wideOpen.waitFor({ state: "detached" });
  await press("Overview");

  await press("Open 一覧に足した物が出る");
  const said = page
    .getByRole("region", { name: "Spec" })
    .getByText("足した物がすぐ一覧に出る");
  await said.waitFor();
  await press("Comment");
  await said.click();
  await page.getByRole("textbox", { name: "Comment" }).fill("数も出して");
  await page.keyboard.press("Enter");
  await page.getByText("数も出して").waitFor();
  expect(await comment("数も出して")).toMatchObject({
    file: "specs/shopping.flow.ts",
    ref: "買い忘れを無くす/思い出した物を足す/一覧に足した物が出る",
  });
}, 60_000);

test("フローを流し、テストケースにコメントを書ける", async () => {
  await page.goto(server.resolvedUrls?.local[0] ?? "");
  await press("Overview");
  await page.getByRole("radio", { name: "Tests" }).click();
  await page.getByRole("img", { name: "Passed" }).nth(2).waitFor();
  expect(await page.getByRole("img", { name: "Failed" }).count()).toBe(0);

  await press("Comment");
  await press("残りだけを見る");
  await page.getByRole("textbox", { name: "Comment" }).fill("売り場の順にして");
  await page.keyboard.press("Enter");
  await page.getByText("売り場の順にして").waitFor();
  const note = await comment("売り場の順にして");
  expect(existsSync(join(root, ".scryflow"))).toBe(false);
  expect(note).toMatchObject({
    body: "売り場の順にして",
    file: "specs/shopping.flow.ts",
    ref: "買い忘れを無くす/残りだけを見る",
    env: { url: new URL(page.url()).origin, size: "1280x800", theme: "light" },
  });
  await cli("comments", "reply", note?.id ?? "", "並べました");
  await page.getByText("並べました").waitFor();
  await cli("comments", "resolve", note?.id ?? "");
  await page.locator(".comment.done").getByText("売り場の順にして").waitFor();
}, 60_000);

test("アプリの要素を指して書くと、探し方と添えた絵が残る", async () => {
  const tab = await browser.newPage(VIEW);
  const button = (name: string) =>
    tab.getByRole("button", { name, exact: true });
  try {
    await tab.goto(server.resolvedUrls?.local[0] ?? "");
    await button("Comment").click();
    const title = await tab
      .getByRole("heading", { name: "買い物リスト" })
      .boundingBox();
    if (!title) throw new Error("no heading");
    await tab.mouse.click(title.x + 4, title.y + 4);
    await tab.getByRole("textbox", { name: "Comment" }).fill("大きくして");
    await tab.getByRole("button", { name: /^(Talk|Stop)$/ }).hover();
    await tab.getByText(/^(Talk|Stop)$/).waitFor();
    const choosing = tab.waitForEvent("filechooser");
    await button("Attach a file").click();
    await (
      await choosing
    ).setFiles({
      name: "shot.png",
      mimeType: "image/png",
      buffer: Buffer.from(PNG),
    });
    await tab.getByRole("img", { name: "shot.png" }).waitFor();
    await tab.locator("button[type=submit]").click();
    await tab
      .getByRole("button", { name: /^Comment \d+: 大きくして/ })
      .waitFor();

    const note = await comment("大きくして");
    expect(note).toMatchObject({
      elements: [
        {
          page: "/",
          locator: { by: "role", role: "heading", name: "買い物リスト" },
        },
      ],
      attachments: [{ name: "shot.png", type: "image/png" }],
    });
    expect([...(await readFile(note?.attachments[0]?.path ?? ""))]).toEqual(
      PNG,
    );
    await tab.getByRole("button", { name: /^Comment \d+: 大きくして/ }).click();
    const shown = tab.getByRole("img", { name: "shot.png" });
    const sent = await tab.request.get(
      new URL((await shown.getAttribute("src")) ?? "", tab.url()).href,
    );
    expect([...(await sent.body())]).toEqual(PNG);
  } finally {
    await tab.close();
  }
}, 60_000);

test("大きさと theme を選ぶと、俯瞰も本物の画面も替わる", async () => {
  await page.keyboard.press("Escape");
  await press("Settings");
  await page.getByRole("radio", { name: "Phone" }).click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await page.keyboard.press("Escape");
  const seen = () => [innerWidth, getComputedStyle(document.body).color];
  const dark = [390, "rgb(237, 237, 237)"];
  const open = page.getByRole("button", { name: "Open 買った物が消える" });
  const shot = page.frameLocator('iframe[title="買い物リスト"]').first();
  await shot.locator("body").waitFor();
  await expect
    .poll(() => shot.locator("body").evaluate(seen), SLOW)
    .toEqual(dark);

  await open.click();
  const app = page.frameLocator('iframe[title="App"]');
  await expect.poll(() => app.getByRole("listitem").count(), SLOW).toBe(1);
  expect(await app.locator("body").evaluate(seen)).toEqual(dark);

  await press("Settings");
  await page.getByRole("radio", { name: "Window" }).click();
  await app.owner().waitFor({ state: "detached" });
  await page.getByRole("radio", { name: "System" }).click();
  await page.keyboard.press("Escape");
}, 60_000);

test("左の欄の幅を変えると、開き直しても同じ幅で出る", async () => {
  const side = page.getByRole("complementary", { name: "Flows" });
  const width = async () => Math.round((await side.boundingBox())?.width ?? 0);
  const handle = page.getByRole("separator", { name: "Panel width" });
  const from = await handle.boundingBox();
  if (!from) throw new Error("no handle");
  expect(await width()).toBe(304);
  await page.mouse.move(from.x + 5, 400);
  await page.mouse.down();
  await page.mouse.move(from.x + 105, 400, { steps: 4 });
  await page.mouse.up();
  await expect.poll(width, SLOW).toBe(404);

  await page.reload();
  await expect.poll(width, SLOW).toBe(404);
}, 60_000);

test("要件を付けた要素が消えたら、その画面が赤くなる", async () => {
  const file = join(root, "specs/shopping.flow.ts");
  const text = await Bun.file(file).text();
  await Bun.write(file, text.replace('買った物を隠す"),', '売り場"),'));
  await press("Overview");
  await page.getByRole("radio", { name: "Tests" }).click();
  await press("Run 買い忘れを無くす");
  await press("残りだけを見る");
  await page
    .getByText("Element not found: 買った物を隠して、残りだけを見られる")
    .first()
    .waitFor();

  await Bun.write(
    file,
    text.replace('getByLabel("買った物を隠す"),', "nothing.here,"),
  );
  await page.getByText("残りだけを見られる (").first().waitFor();
}, 60_000);

test("ファイルの一覧から、要件とフローの中身を開ける", async () => {
  await press("Files");
  const files = page.getByRole("tree", { name: "Files" });
  await files.getByRole("treeitem", { name: "shopping.md" }).click();
  const doc = page.getByRole("region", { name: "specs/shopping.md" }).first();
  await doc.getByText("買う物を1つも忘れない").waitFor();
  await Bun.write(
    join(root, "specs/shopping.md"),
    "# 買い忘れを無くす\n\n書き直した",
  );
  await doc.getByText("書き直した").waitFor();

  await files.getByRole("treeitem", { name: "shopping.flow.ts" }).click();
  await page.getByText('.flow("思い出した物を足す"').waitFor();
  await press("Close");
  await press("Files");
}, 60_000);

test("画面のコードの隣に置いたフローも拾い、要件だけでも読める", async () => {
  await Bun.write(
    join(root, "src/share/share.md"),
    "# 家族と分ける\n\n## 決めた事\n\n- 一覧は1つだけ\n",
  );
  await Bun.write(
    join(root, "src/share/share.flow.ts"),
    'import { sf } from "scryflow";\nimport text from "./share.md";\nexport const share = sf.spec(text, { flows: [] });\n',
  );
  await page.getByRole("radio", { name: "Requirements" }).click();
  await press("家族と分ける");
  const paper = page.locator(".spec");
  await paper.getByRole("heading", { name: "決めた事" }).waitFor();
  expect(await paper.getByText("一覧は1つだけ").isVisible()).toBe(true);
  await expect
    .poll(async () => {
      const { x = 0, width = 0 } = (await paper.boundingBox()) ?? {};
      return x > 304 && x + width < 1280;
    }, SLOW)
    .toBe(true);
}, 60_000);

test("include を渡すと、その glob に合うファイルだけをフローとして並べる", async () => {
  const moved = await copied();
  await cp(join(moved, "specs"), join(moved, "flows"), { recursive: true });
  await rename(
    join(moved, "flows/shopping.flow.ts"),
    join(moved, "flows/shopping.scry.ts"),
  );
  const other = await served(moved, scryflow({ include: "flows/*.scry.ts" }));
  const tab = await browser.newPage(VIEW);
  try {
    await tab.goto(other.resolvedUrls?.local[0] ?? "");
    await tab.getByRole("button", { name: "Overview", exact: true }).click();
    await tab.locator(".spec").getByText("売り場で片手で使う").waitFor(SLOW);
    await tab.getByRole("button", { name: "Files", exact: true }).click();
    const files = tab.getByRole("tree", { name: "Files" });
    await files.getByRole("treeitem", { name: "shopping.scry.ts" }).waitFor();
    expect(
      await files.getByRole("treeitem", { name: "shopping.flow.ts" }).count(),
    ).toBe(0);
  } finally {
    await tab.close();
    await other.close();
    await rm(moved, { recursive: true, force: true });
  }
}, 60_000);

test("下の道具がガラスの面で出る", async () => {
  const tab = await browser.newPage(VIEW);
  const errors: string[] = [];
  tab.on("pageerror", (e) => errors.push(e.message));
  try {
    await tab.goto(server.resolvedUrls?.local[0] ?? "");
    const bar = tab.getByRole("toolbar", { name: "Tools" });
    await bar.waitFor();
    expect(await bar.getByRole("button").count()).toBe(2);
    const glass = () =>
      tab.evaluate(() => {
        const shadow = document.querySelector("scryflow-tool")?.shadowRoot;
        const bar = shadow?.querySelector('[role="toolbar"]');
        const layer = bar?.querySelector(".liqui-glass__refract");
        const id =
          layer &&
          /#([\w-]+)/.exec(getComputedStyle(layer).backdropFilter)?.[1];
        return {
          filter: Boolean(id && shadow?.getElementById(id)),
          text: getComputedStyle(bar?.querySelector("button") ?? document.body)
            .color,
        };
      });
    await expect.poll(async () => (await glass()).filter, SLOW).toBe(true);

    const look = tab.getByRole("button", { name: "Overview", exact: true });
    await look.hover();
    await tab.getByText("⌥V").waitFor();

    await tab.getByRole("button", { name: "Comment", exact: true }).focus();
    await tab.keyboard.press("ArrowRight");
    const ring = () => look.evaluate((x) => getComputedStyle(x).boxShadow);
    await expect.poll(ring, SLOW).toContain("inset");

    const { text } = await glass();
    await tab.emulateMedia({ colorScheme: "dark" });
    await expect.poll(async () => (await glass()).text, SLOW).not.toBe(text);
    expect(errors).toEqual([]);
  } finally {
    await tab.close();
  }
}, 60_000);

async function withApp(
  changes: Record<string, (text: string) => string>,
  tried: (url: string, app: string) => Promise<void>,
) {
  const app = await copied();
  for (const [file, change] of Object.entries(changes))
    await writeFile(
      join(app, file),
      change(await readFile(join(app, file), "utf8")),
    );
  await Bun.write(
    join(app, "specs/share.flow.ts"),
    'import { sf } from "scryflow";\nexport const share = sf.spec("家族と分ける", { flows: [] });\n',
  );
  const other = await served(app, scryflow());
  try {
    await tried(other.resolvedUrls?.local[0] ?? "", app);
  } finally {
    await other.close();
    await rm(app, { recursive: true, force: true });
  }
}
const LOOK =
  '<p id="look"></p><script>look.textContent = `${matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"} ${innerWidth}x${innerHeight}`</script></body>';
const REST = "買い忘れを無くす/残りだけを見る";

test(
  "CLI の run は、フローを Chrome で流して、通ったかを終わり方で返す",
  () =>
    withApp({}, async (url) => {
      const all = await ran("--url", url);
      expect(all.err).toBe("");
      expect(all.out.trim().split("\n")).toEqual([
        "✓ 買い忘れを無くす/思い出した物を足す  3 screens",
        "✓ 買い忘れを無くす/思い出した物を足す/名前が無ければ断る  1 screen",
        `✓ ${REST}  1 screen, 1 todo`,
        "0 failed, 3 passed",
      ]);
      expect(all.code).toBe(0);

      const one = await ran("--url", url, REST, "--json");
      expect(JSON.parse(one.out)).toEqual([
        {
          ref: REST,
          file: "specs/shopping.flow.ts",
          status: "passed",
          screens: [
            { ref: `${REST}/買った物が消える`, status: "passed" },
            { ref: `${REST}/店の売り場の順に並ぶ`, status: "todo" },
          ],
        },
      ]);

      const none = await ran("--url", url, "無い機能");
      expect(none.err).toContain("No flow 無い機能. There are:");
      expect(none.code).toBe(1);
    }),
  120_000,
);

test(
  "CLI の run は、--size と --theme の見た目でアプリを開く",
  () =>
    withApp(
      {
        "index.html": (html) => html.replace("</body>", LOOK),
        "specs/shopping.flow.ts": (flow) =>
          flow.replace(
            "await sf.expect(screen.getByRole",
            'await sf.expect(screen.getByText("dark 390x780")).toBeVisible();\n      await sf.expect(screen.getByRole',
          ),
      },
      async (url) => {
        const worn = ["--size", "phone", "--theme", "dark"];
        expect((await ran("--url", url, REST, ...worn)).code).toBe(0);
        const plain = await ran("--url", url, REST);
        expect(plain.out).toContain("買った物が消える: ");
        expect(plain.code).toBe(1);
      },
    ),
  120_000,
);

test(
  "CLI の run は、落ちた画面と理由を出して 1 で終わる",
  () =>
    withApp(
      {
        "specs/shopping.flow.ts": (flow) =>
          flow.replace(
            'getByRole("link", "足す")',
            'getByRole("link", "無い")',
          ),
      },
      async (url) => {
        const { out, code } = await ran("--url", url, "--json");
        const [add, refuse, rest]: FlowResult[] = JSON.parse(out);
        expect(code).toBe(1);
        expect(add?.screens.map((x) => x.status)).toEqual([
          "passed",
          "failed",
          "skipped",
        ]);
        expect(add?.screens[1]?.why).toContain("無い");
        expect(refuse?.screens[0]?.why).toContain(
          "Stopped at “足す画面が開く”",
        );
        expect([add?.status, refuse?.status, rest?.status]).toEqual([
          "failed",
          "failed",
          "passed",
        ]);

        const told = await ran(
          "--url",
          url,
          REST,
          "買い忘れを無くす/思い出した物を足す",
        );
        expect(told.out).toContain(
          "✗ 買い忘れを無くす/思い出した物を足す\n    足す画面が開く: ",
        );
        expect(told.out).toContain("2 failed, 1 passed");
        expect(told.code).toBe(1);
      },
    ),
  120_000,
);

const sizeOf = async (file: string) => {
  const bytes = await readFile(file);
  expect([...bytes.subarray(0, 8)]).toEqual(PNG);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test(
  "CLI の render は、頼んだ画面を、頼んだ大きさの PNG に書く",
  () =>
    withApp({}, async (url) => {
      const add = "買い忘れを無くす/思い出した物を足す";
      const one = await scry(
        ...["render", "--url", url, `${add}/足す画面が開く`, "--size", "phone"],
      );
      expect(one.err).toBe("");
      expect(one.out.trim()).toEndWith(
        "買い忘れを無くす-思い出した物を足す-足す画面が開く.phone.light.png",
      );
      expect(await sizeOf(one.out.trim())).toEqual([390, 780]);

      const todo = await scry(
        ...["render", "--url", url, `${REST}/店の売り場の順に並ぶ`],
      );
      expect(todo.err).toContain("isn’t built yet");
      expect(todo.code).toBe(1);
      const flow = await scry("render", "--url", url, add);
      expect(flow.err).toContain(`No screen ${add}. There are:`);
      expect(flow.code).toBe(1);
      expect((await scry("render", "--url", url)).code).toBe(2);
    }),
  120_000,
);

test(
  "CLI の render --comment は、書いた時の見た目で撮り、指した要素を切り出す",
  () =>
    withApp(
      {
        "index.html": (html) =>
          html.replace(
            "</body>",
            '<p id="ghost" style="visibility: hidden">ghost</p></body>',
          ),
      },
      async (url, app) => {
        const spot = {
          page: "/",
          label: "買い物リスト",
          html: "<h1>",
          state: null,
        };
        const wrote = await fetch(`${url}__scryflow/comment`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "put",
            comment: {
              id: "render-me",
              createdAt: new Date().toISOString(),
              body: "見出しを大きく",
              ref: "買い忘れを無くす/思い出した物を足す/買う物の一覧が出る",
              file: "specs/shopping.flow.ts",
              elements: [
                {
                  ...spot,
                  at: ["#gone"],
                  locator: {
                    by: "role",
                    role: "heading",
                    name: "買い物リスト",
                  },
                },
                { ...spot, at: ["h1"] },
                { ...spot, at: ["#gone"], label: "消えた物" },
                { ...spot, at: ["#ghost"], label: "隠れた物" },
              ],
              env: { url, size: "800x500", theme: "dark" },
              attachments: [],
            },
          }),
        });
        expect(wrote.status).toBe(200);
        const { out, err, code } = await scry(
          ...["render", "--url", url, "--comment", "render", "--json"],
          ...["--root", app],
        );
        expect(code).toBe(0);
        expect(err).toContain("Not on the screen now: 消えた物");
        expect(err).toContain("Not on the screen now: 隠れた物");
        const made: Rendered = JSON.parse(out);
        expect([made.size, made.theme]).toEqual(["800x500", "dark"]);
        expect(await sizeOf(made.file)).toEqual([800, 500]);
        const [byLocator, byPath, ...gone] = made.elements;
        expect(gone).toEqual([{ label: "消えた物" }, { label: "隠れた物" }]);
        const size = await sizeOf(byLocator?.file ?? "");
        expect(size).toEqual(await sizeOf(byPath?.file ?? ""));
        expect(size[0]).toBeLessThan(800);
        expect(size[1]).toBeLessThan(100);
      },
    ),
  120_000,
);

test("CLI の run は、アプリが動いていなければ、立ててと言って 1 で終わる", async () => {
  const { err, code } = await ran("--url", "http://127.0.0.1:9");
  expect(err).toContain("Start the dev server");
  expect(code).toBe(1);
  expect((await ran()).code).toBe(2);
  expect(
    (await ran("--url", "http://127.0.0.1:9", "--size", "huge")).code,
  ).toBe(2);
});
