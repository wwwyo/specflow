import { existsSync, realpathSync } from "node:fs";
import { chmod, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { styles } from "../ui/css.ts";
import { script } from "./src/bundle/script.ts";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

async function notice(name: string) {
  const homes = ["node_modules", "../ui/node_modules"].map(path);
  const beside = homes.flatMap((home) =>
    ["react-dom", "@tailwindcss/cli"]
      .filter((user) => existsSync(join(home, user)))
      .map((user) =>
        join(
          realpathSync(join(home, user)),
          user.startsWith("@") ? "../.." : "..",
        ),
      ),
  );
  const root = [...homes, ...beside]
    .map((home) => join(home, name))
    .find((at) => existsSync(`${at}/package.json`));
  if (!root) throw new Error(`${name} is not installed`);
  const { version, license } = await Bun.file(`${root}/package.json`).json();
  const [file] = await Array.fromAsync(new Bun.Glob("LICENSE*").scan(root));
  return `## ${name} ${version} (${license})\n\n${file ? (await Bun.file(`${root}/${file}`).text()).trim() : ""}\n`;
}
const bundled = [
  "@liqui-design/glass",
  "@phosphor-icons/core",
  "@ui-sdk/core",
  "@ui-sdk/react",
  "clsx",
  "dom-accessibility-api",
  "react",
  "react-dom",
  "rrweb-snapshot",
  "scheduler",
  "tailwind-merge",
  "tailwindcss",
];

const { shadow } = await styles([path("src/client")]);
await Bun.write(path(".parts/shadow.css"), shadow);

const screen = await script(path("src/client/main.ts"), true);
await rm(path("dist"), { recursive: true, force: true });
const { success, logs } = await Bun.build({
  entrypoints: [path("src/server/server.ts"), path("src/adapters/vite.ts")],
  outdir: path("dist"),
  naming: { entry: "[name].[ext]" },
  target: "node",
  packages: "external",
  splitting: true,
});
if (!success) throw new AggregateError(logs);
const cli = await Bun.build({
  entrypoints: [path("../cli/src/main.ts")],
  outdir: path("dist"),
  naming: { entry: "cli.js" },
  target: "node",
  banner: "#!/usr/bin/env node",
});
if (!cli.success) throw new AggregateError(cli.logs);
await chmod(path("dist/cli.js"), 0o755);
await Bun.write(path("dist/script.js"), screen.code);
await Bun.write(
  path("dist/THIRD-PARTY-NOTICES.md"),
  (await Promise.all(bundled.map(notice))).join("\n"),
);
