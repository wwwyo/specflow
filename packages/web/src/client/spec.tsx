import { type Paper, paperOf } from "./flows.ts";
import { Icon } from "./react.tsx";
import { proseOf, type Said, titleOf } from "./spec.ts";

export const Sheet = ({ page }: { page: Paper }) => (
  <article className="page">
    <header className="file">
      <Icon name="text" />
      {page.name}
    </header>
    <div
      className="prose"
      dangerouslySetInnerHTML={{
        __html: proseOf("h2", page.title, page.text),
      }}
    />
  </article>
);

export function Note({ said: { note, at } }: { said: Said }) {
  const page = paperOf(note, at);
  return (
    <div className={note.must ? "note must" : "note"}>
      {note.must ? <Icon name="check" /> : null}
      <div
        className="prose"
        dangerouslySetInnerHTML={{
          __html: proseOf("h3", titleOf(note, page), page.text),
        }}
      />
    </div>
  );
}
