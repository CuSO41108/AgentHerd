# 0108. Documents the owner reads: Markdown files in a folder, drawn on a 文档 page

Status: Accepted

Date: 2026-11-30

## Context

Tasks already write long results into files (an issue shortlist, a research summary, a
post-mortem), and the Herder names the path in one line. The owner then opens the file in an
editor, or never reads it. The owner asked for a place in AgentHerd to read them, like a Feishu
or AFFiNE document, and to keep them in order (folders, pins) without editing them by hand.

We looked at AFFiNE, Outline, Docmost, AppFlowy, 思源笔记, BlockNote, Plate, Milkdown, Novel,
Notesnook, Vditor and Trilium. The editors keep their own block formats; an agent would have to
write that format, and a broken block breaks the page. The owner's direction: the writers are
agents, so the format must be what agents write well (「coding 驱动」), and mermaid diagrams are
out (「太丑了」).

## Decision

1. **A document is a Markdown file in `~/.agentherd/docs`.** One article is `<folder>/<title>/index.md`
   with its pictures and HTML files beside it, or a loose `name.md`. Plain GFM: headings, lists,
   tables, task lists, code. A little YAML at the top: `title`, `summary` (the conclusion),
   `by`, `agent`, `created`, `tags`, `status: draft` while it is being written. No custom
   syntax (no `:::`, no Markdoc tags, no MDX). Rich parts are fenced blocks named by language:
   `html` (drawn in a sandboxed frame), `svg` (drawn as a picture) and `herd-ui`.
2. **The folder is a Git repository.** The host commits after every change the owner makes on
   the page and, three seconds after the folder goes quiet, whatever agents wrote. Nothing an
   agent writes is lost; the article shows how many versions it has. Without Git the page works
   and says changes are not kept as versions.
3. **Agents write, code checks.** Every new task is told where and how to write a document and to
   call `DOCS_CHECK` (a read-only tool on the MCP gateway) when done. It lists, with line numbers,
   a broken YAML, a missing title, missing pictures or linked files, an unclosed code block, an
   empty or broken `html`/`svg`/`herd-ui` block. The page shows the same list on top of an
   article that has problems. The Herder asks a task for a document when the owner wants
   something to read, and names its path in one line instead of pasting it.
4. **The 文档 page reads; it does not edit.** Left: the library (search with ⌘K, 置顶, folders
   with counts, new document, new folder, and a ⋯ menu to rename, move, pin, show in Finder and
   delete). Right: the article, AFFiNE-like: big title, a line of who and when, tags, a blue
   结论 box from `summary`, then the body. Markdown is drawn with react-markdown and remark-gfm;
   code is coloured by shiki, loaded the first time a code block is drawn and run with its
   JavaScript regex engine (the page allows no WebAssembly). Articles with three or more
   headings get a column of dashes on the right, one per heading; hovering shows the headings
   and a click scrolls there.
6. **When an agent finishes an article, the owner hears it.** Three seconds after agents stop
   writing, an article that is not a draft and was not finished before is told in the
   Herder's conversation without a model call: 「📄 文档写好了：「title」」, its conclusion, and
   the file as a herd-ui `file` item, so the pet shows an 打开 button and Feishu shows the path.
   Articles already there when the app starts, the owner's own, and renames or moves are not
   told.
5. **Files beside an article are read by main, only inside the docs folder.** The page cannot
   read the disk; main serves pictures (png, jpeg, gif, webp, svg as data URLs, at most 10 MB)
   and HTML files (at most 2 MB) whose real path is inside `~/.agentherd/docs`, and opens or
   reveals only such paths. HTML runs in an `iframe` with `sandbox="allow-scripts"` and no same
   origin: it cannot reach the app, the host or the files. Pictures from the web are links, not
   drawn (the page loads nothing from the network).

## Alternatives

- **Embed an editor (BlockSuite, BlockNote, Plate).** Rich, but its own block format, many
  dependencies, and editing is not what the owner asked for. Rejected for now.
- **MDX or Markdoc.** Components in documents; MDX runs code, Markdoc needs tags agents get
  wrong. Rejected: fenced blocks carry the same with plain Markdown.
- **Store documents in herd.db.** Agents already write files; a folder works with any editor and
  with Git. Rejected.
- **Feishu docs as the source.** Needs the owner's Feishu, and a network round trip to read.
  Rejected; a later export can publish a document there.
- **Mermaid for diagrams.** Rejected by the owner; agents draw SVG or HTML.

## Consequences

- Documents live outside herd.db and survive a reinstall; the owner can open them in any editor.
- Git becomes a soft dependency of this page.
- Diagrams are only as good as the SVG or HTML the agent writes. A shared diagram style is a
  later decision.
- Editing in the page, comments and select-to-ask are not part of this version.

## Tests

`packages/host/test/docs.test.ts` (front matter, problems with line numbers, folders, pins,
rename, move, delete, commits, `DOCS_CHECK` only inside the folder, telling a finished article
once), `packages/core/test/e2e/tell.e2e.test.ts` (the line reaches the owner and the Herder's lines),
`apps/desktop/test/docs.test.ts` (library tree, link targets, headings, times, main reads only inside
the folder).

## Changed 2026-11-30: the owner edits in place

The owner asked to edit articles on the page (「这个怎么我们也没办法编辑啊」) and chose editing in
place over a source view. 「编辑」 turns the reader into a Milkdown (Crepe, MIT) editor dressed like
the reader; the title and conclusion are fields of their own. Saving writes the body back as
Markdown, keeps the rest of the YAML and commits 「编辑「title」」. A save is refused when the file
changed after editing began (an agent wrote meanwhile), so nothing it wrote is lost. ⌘S saves,
Esc or 取消 discards after asking. A new article opens in the editor.

The first editor looked just like the reader, and the owner said editing did not feel like
editing (「这里编辑手感都不变的啊。。。，正常编辑器不都是会变化的」). While editing, the article sits
on a raised sheet, the block under the mouse is lit, the caret and selection are in the accent
colour, the selection toolbar and block handles are drawn in full colour, and the top bar shows
「编辑中」, or 「编辑中 · 有改动没保存」 once something changed.

The two icons for new articles and folders beside the 文档 heading looked out of place
(「为什么要放在这，感觉很奇怪」); there is one 「新建」 button under the search instead, and a folder
row shows a 「+」 for a new article inside it.
