// 文档 page helpers (ADR 0108): the library tree and where an article's files are.

import type { DocEntry, DocFolder, DocsTree } from "@agentherd/host/api";

export interface FolderNode {
  path: string;
  name: string;
  folders: FolderNode[];
  docs: DocEntry[];
  /** Articles inside, at any depth. */
  total: number;
}

const byName = (a: string, b: string) => a.localeCompare(b, "zh-Hans-CN");

/** The folders as a tree with their articles; the top holds the loose articles. */
export function libraryTree(tree: DocsTree): FolderNode {
  const top: FolderNode = { path: "", name: "", folders: [], docs: [], total: 0 };
  const nodes = new Map<string, FolderNode>([["", top]]);
  const node = (path: string): FolderNode => {
    const found = nodes.get(path);
    if (found !== undefined) return found;
    const i = path.lastIndexOf("/");
    const made: FolderNode = { path, name: path.slice(i + 1), folders: [], docs: [], total: 0 };
    nodes.set(path, made);
    node(i < 0 ? "" : path.slice(0, i)).folders.push(made);
    return made;
  };
  for (const f of [...tree.folders].sort((a: DocFolder, b: DocFolder) => byName(a.path, b.path)))
    node(f.path);
  for (const d of tree.docs) node(d.folder).docs.push(d);
  const count = (n: FolderNode): number => {
    n.folders.sort((a, b) => byName(a.name, b.name));
    n.docs.sort((a, b) => b.updated.localeCompare(a.updated));
    n.total = n.docs.length + n.folders.reduce((sum, f) => sum + count(f), 0);
    return n.total;
  };
  count(top);
  return top;
}

/** Articles whose title, summary or folder has every word of the query. */
export function searchDocs(docs: DocEntry[], query: string): DocEntry[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== "");
  if (words.length === 0) return [];
  return docs.filter((d) => {
    const text = `${d.title} ${d.summary ?? ""} ${d.folder}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The folders that hold an article, outermost first: they open so it shows in the tree. */
export function foldersOf(id: string): string[] {
  const parts = id.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/**
 * What a link or picture in an article points at: a web address, another article, a file
 * beside it (full path), or a heading in the same article.
 */
export type DocTarget =
  | { kind: "web"; url: string }
  | { kind: "doc"; id: string }
  | { kind: "file"; path: string }
  | { kind: "anchor"; id: string };

function normal(parts: string[]): string[] {
  const out: string[] = [];
  for (const p of parts) {
    if (p === "" || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out;
}

/** Joins a relative path onto a folder, with "/" (both are as main gives them). */
export function joinPath(base: string, rel: string): string {
  const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const root = base.startsWith("/") ? "/" : "";
  const parts = normal([...base.split(/[\\/]/), ...rel.split(/[\\/]/)]);
  return root + parts.join(sep);
}

export function docTarget(href: string, base: string, docsRoot: string): DocTarget | undefined {
  const raw = href.trim();
  if (raw === "") return undefined;
  if (raw.startsWith("#")) return { kind: "anchor", id: decodeURIComponent(raw.slice(1)) };
  if (/^https?:\/\//i.test(raw) || /^mailto:/i.test(raw)) return { kind: "web", url: raw };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return undefined;
  let path: string;
  try {
    path = decodeURIComponent(raw.split("#")[0] ?? "");
  } catch {
    return undefined;
  }
  const full = path.startsWith("/") ? joinPath("/", path) : joinPath(base, path);
  const rootNorm = joinPath(docsRoot, ".");
  if (/\.md$/i.test(full) && full.startsWith(`${rootNorm}/`)) {
    const rel = full.slice(rootNorm.length + 1).replace(/\\/g, "/");
    return { kind: "doc", id: rel.endsWith("/index.md") ? rel.slice(0, -"/index.md".length) : rel };
  }
  return { kind: "file", path: full };
}

/** A heading's anchor: its text, lower case, spaces as dashes. */
export function slug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 刚刚 / N 分钟前 / 今天 HH:MM / 昨天 HH:MM / MM-DD / YYYY-MM-DD. */
export function whenText(iso: string, now = new Date()): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  const minutes = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(t)) / 86_400_000);
  const clock = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  if (days === 0) return `今天 ${clock}`;
  if (days === 1) return `昨天 ${clock}`;
  if (t.getFullYear() === now.getFullYear()) return `${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** 「约 N 分钟读完」 from the character count (about 400 Chinese characters a minute). */
export function readingText(chars: number): string {
  return `约 ${Math.max(1, Math.round(chars / 400))} 分钟读完`;
}

/** An HTML block drawn in a sandboxed frame: it reports its height to the page. */
export function embedHtml(html: string, dark: boolean): string {
  const size = `<script>(function(){function s(){parent.postMessage({ahDocHeight:document.documentElement.scrollHeight},"*")}new ResizeObserver(s).observe(document.documentElement);addEventListener("load",s);s();})();</script>`;
  const style = `<style>html,body{margin:0;font-family:-apple-system,"PingFang SC",sans-serif;color:${dark ? "#e8e8e8" : "#141414"};background:transparent}</style>`;
  return /<html[\s>]/i.test(html)
    ? html.replace(/<\/body>/i, `${size}</body>`)
    : `${style}${html}${size}`;
}

/** A heading of an article, for the dashes on the right of the reader. */
export interface DocHeading {
  level: 2 | 3;
  text: string;
  id: string;
  /** Unique within the article, for React. */
  key: string;
}

/**
 * The headings of a Markdown body in order, outside code blocks. `#` and `##` count as the
 * top level (the reader draws `#` as `##`), `###` as the second; deeper ones are left out.
 */
export function docHeadings(body: string): DocHeading[] {
  const out: DocHeading[] = [];
  let fence: string | undefined;
  for (const line of body.split("\n")) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f?.[1] !== undefined) {
      if (fence === undefined) fence = f[1][0];
      else if (f[1][0] === fence) fence = undefined;
      continue;
    }
    if (fence !== undefined) continue;
    const h = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h?.[1] === undefined || h[2] === undefined) continue;
    const text = h[2]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[`*_~]/g, "")
      .trim();
    if (text === "") continue;
    out.push({
      level: h[1].length <= 2 ? 2 : 3,
      text,
      id: slug(text),
      key: `${out.length}:${slug(text)}`,
    });
  }
  return out;
}

/** Languages a code block may name for colours; anything else is drawn plain. */
const SHIKI_LANG_NAMES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  js: "javascript",
  ts: "typescript",
  py: "python",
  yml: "yaml",
  md: "markdown",
  rs: "rust",
  golang: "go",
};

const highlighted = new Map<string, Promise<string | undefined>>();

/** The one highlighter, made the first time; shiki's JS regex engine, since the page allows no WebAssembly. */
let highlighter:
  | Promise<{
      codeToHtml(code: string, opts: object): string;
      loadLanguage(...langs: string[]): Promise<void>;
      getLoadedLanguages(): string[];
      known: Set<string>;
    }>
  | undefined;

function getHighlighter() {
  highlighter ??= (async () => {
    const [{ bundledLanguages, createHighlighter }, { createJavaScriptRegexEngine }] =
      await Promise.all([import("shiki"), import("shiki/engine/javascript")]);
    const h = await createHighlighter({
      themes: ["github-light", "github-dark"],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
    return {
      codeToHtml: (code: string, opts: object) =>
        h.codeToHtml(code, opts as Parameters<typeof h.codeToHtml>[1]),
      loadLanguage: (...langs: string[]) =>
        h.loadLanguage(...(langs as Parameters<typeof h.loadLanguage>)),
      getLoadedLanguages: () => h.getLoadedLanguages() as string[],
      known: new Set(Object.keys(bundledLanguages)),
    };
  })();
  // A failed load is tried again next time instead of being kept.
  highlighter.catch(() => {
    highlighter = undefined;
  });
  return highlighter;
}

/**
 * A code block in colour (shiki, loaded the first time it is needed), as HTML with a light
 * and a dark colour per token. Undefined for a language shiki does not know.
 */
export function highlight(code: string, lang: string): Promise<string | undefined> {
  const name = SHIKI_LANG_NAMES[lang] ?? lang;
  if (name === "" || name === "text" || name === "plain" || code.length > 60_000)
    return Promise.resolve(undefined);
  const key = `${name}\u0001${code}`;
  let done = highlighted.get(key);
  if (done === undefined) {
    done = getHighlighter()
      .then(async (h) => {
        if (!h.known.has(name)) return undefined;
        if (!h.getLoadedLanguages().includes(name)) await h.loadLanguage(name);
        return h.codeToHtml(code, {
          lang: name,
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false,
        });
      })
      .catch(() => {
        highlighted.delete(key);
        return undefined;
      });
    if (highlighted.size > 200) highlighted.clear();
    highlighted.set(key, done);
  }
  return done;
}
