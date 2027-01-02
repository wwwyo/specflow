# scryflow

## Story

作る人が、動いている自分のアプリを触りながら要件を決め、直してほしい所を指して話すだけで、agent に直してもらえる。

Core actions:

- 1つの機能の画面を、流れの順に見渡す — 作る・直すたび
- 画面や要件を指して、話してコメントする — 気付くたび
- 直った所を、フローを流して確かめる — agent が直すたび

## 構造

bun の workspace。npm に出すのは `packages/web` の `scryflow` 1つ。

- `packages/cli/`: terminal から使う `scryflow` command と、コメントの置き場。`run` と `render` は手元の Chrome を起こし、`/__scryflow/cli` の頁でフローを流す。npm には出さず、build で `scryflow` の `dist/cli.js` に入る
- `packages/web/`: 使う人の project に入る物。`src/` は `client`（ページに入る script）、`bundle`（フローを探してまとめる）、`server`（Request に答える）、`adapters`（vite）
- `packages/ui/`: `packages/web` と `apps/web` が使う部品。ガラスの面は [Liqui Design](https://liqui.design)、動きは UI SDK。npm には出さず、使う側が bundle する
- `apps/web/`: scryflow が deploy して動かす HP と画面。[Void](https://void.cloud) の app で、決まりは `apps/web/AGENTS.md`。logo は `apps/web/public/`
- `examples/web/`: 見本のアプリ。テストもこれを開く
- `skills/`・`DESIGN.md`: 配る skill と、見た目の決まり

## セットアップ

ツールは mise で管理している。command は root で打つ。

```bash
mise install
bun install
bun run dev      # examples/web を http://localhost:5173 で開く
bun run test     # build してから、単体と、Chrome で examples/web を触るテスト
bun run check    # 型検査。dist の型は packages/web/types/ に手で書く
bun fmt
bun lint
bun run lint:md
```

- 素の `bun test` は build しない。ブラウザのテストは手元の Chrome を使い、別の場所なら `CHROME_PATH` で渡す
- `dist/` は commit しない。`packages/web` で `bun pm pack` を打つと、build し、root の README・LICENSE・skills を写して、配る tgz を作る

## 決まり

- 入れたアプリの本番に何も残さない。plugin は dev と preview の server の hook だけを持つ
- 画面側の依存は `dist/script.js` にまとめ、入れる側の依存は `vite` だけに保つ。足したら `packages/web/build.ts` の `bundled` にも足す
- 画面の部品は UI SDK、icon は Phosphor の bold を使う。UI は shadow root に閉じ、アプリの見た目を変えない
- ツールの文字は英語、要件・フロー・画面の名前は書いた人の言葉のまま出す
- 写した画面と通信の返事は、そのブラウザにだけ置く。書き込みの通信は、本人が ▶ を押した時か、CLI の `run` か `render` で流した時だけ送る。`render` は、頼まれた画面の絵だけを OS の一時 folder に書く
- 特定のアプリや repo の都合を持ち込まない

## 技術スタック

- TypeScript・Bun・Vite 8
- 画面側: React、[UI SDK](https://ui-sdk.dev)（beta）、Tailwind CSS、rrweb-snapshot
- テスト: bun test、playwright-core

## 公開

- README は英語が正本。`docs/README.ja.md` も同じ変更で直す
- `packages/web/package.json` の `version` を上げて main に入れ、`v<version>` の tag を push すると、`release.yml` が tgz を npm に stage し、同じ tgz を付けた Release を下書きで作る
- stage には npm の trusted publisher に `release.yml` の登録が要る。owner が npmjs.com でし、登録から 2 日以内に tag を push する
- 公開は owner の返事をもらってから。npm は owner が npmjs.com の Staged Packages で承認し、Release は `gh release edit v<version> --draft=false` でする

## Glossary

**機能（Feature）**: 作る人がやりたいこと1つ。`sf.spec` で書き、**フロー**と要件の Markdown を持つ。

**フロー（Flow）**: **画面**を順につないだ道筋。`sf.flow` で書き、途中の画面から分けられる。

**画面（Screen）**: フローの1段と、そこで見えるもの。操作と、その画面に付く**要件**・**ノート**を持つ。まだ無い段は `todo` と書く。

**要件（expect）**: 画面が満たすこと。文と、要素を返すか `sf.expect` で確かめる関数の組。文だけなら、出すだけで確かめない。

**ノート（note）**: フロー・画面・要素に添える、確かめない記述。
