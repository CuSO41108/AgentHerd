/**
 * Files beside an article in the docs folder (ADR 0108). The 文档 page shows them, but its page
 * cannot read the disk; main reads them here, and only inside the docs folder.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, resolve, sep } from "node:path";
import { PICTURE_MAX_BYTES, pictureMime } from "./open-file.ts";

/** An HTML file drawn in a document is at most this big. */
export const DOC_HTML_MAX_BYTES = 2 * 1024 * 1024;

/** The real path of `raw` when it is inside `root`, else undefined. Links out of it are refused. */
export function insideDocs(raw: unknown, root: string): string | undefined {
  if (typeof raw !== "string" || raw === "" || !isAbsolute(raw)) return undefined;
  try {
    const top = realpathSync(root);
    const path = realpathSync(resolve(raw));
    return path === top || path.startsWith(`${top}${sep}`) ? path : undefined;
  } catch {
    return undefined;
  }
}

function sizeOf(path: string): number | undefined {
  try {
    const s = statSync(path);
    return s.isFile() ? s.size : undefined;
  } catch {
    return undefined;
  }
}

/** A picture inside the docs folder as a data URL: png, jpeg, gif, webp or svg. */
export function docPicture(raw: unknown, root: string): string | undefined {
  const path = insideDocs(raw, root);
  if (path === undefined) return undefined;
  const size = sizeOf(path);
  if (size === undefined || size === 0 || size > PICTURE_MAX_BYTES) return undefined;
  const data = readFileSync(path);
  if (extname(path).toLowerCase() === ".svg") {
    const text = data.toString("utf8");
    if (!/<svg[\s>]/i.test(text)) return undefined;
    // An <img> never runs what an SVG carries, so this is safe to draw.
    return `data:image/svg+xml;base64,${data.toString("base64")}`;
  }
  const mime = pictureMime(data);
  return mime === undefined ? undefined : `data:${mime};base64,${data.toString("base64")}`;
}

/** An HTML file inside the docs folder, as text for a sandboxed frame. */
export function docHtml(raw: unknown, root: string): string | undefined {
  const path = insideDocs(raw, root);
  if (path === undefined || !/\.html?$/i.test(path)) return undefined;
  const size = sizeOf(path);
  if (size === undefined || size > DOC_HTML_MAX_BYTES) return undefined;
  return readFileSync(path, "utf8");
}
