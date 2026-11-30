// One article on the 文档 page (ADR 0108): read-only, drawn from the Markdown file.
// Pictures and HTML files beside it are read by main; HTML runs in a sandboxed frame.

import type { DocView } from "@agentherd/host/api";
import { Check, Copy, FolderOpen, PenLine, Pin, PinOff, TriangleAlert } from "lucide-react";
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  type DocHeading,
  docHeadings,
  docTarget,
  embedHtml,
  highlight,
  readingText,
  slug,
  whenText,
} from "../docs";

function useDark(): boolean {
  const query = "(prefers-color-scheme: dark)";
  const [dark, setDark] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark;
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="ah-doc-copy"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <Check size={12} /> : <Copy size={12} />}
      {done ? "已复制" : "复制"}
    </button>
  );
}

function HtmlFrame({ html, label, onOpen }: { html: string; label: string; onOpen?: () => void }) {
  const dark = useDark();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const h = (e.data as { ahDocHeight?: unknown } | null)?.ahDocHeight;
      if (typeof h === "number" && h > 0) setHeight(Math.min(Math.ceil(h), 2400));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return (
    <div className="ah-doc-embed">
      <div className="ah-doc-embed-bar">
        <span className="ah-doc-embed-tag">{label}</span>
        在隔离窗口里运行，碰不到 App 和你的文件
        {onOpen !== undefined && (
          <button type="button" onClick={onOpen}>
            单独打开
          </button>
        )}
      </div>
      <iframe
        ref={frame}
        title={label}
        sandbox="allow-scripts"
        srcDoc={embedHtml(html, dark)}
        style={{ height }}
      />
    </div>
  );
}

/** An HTML file the article links to as a picture-like embed: `![](./chart.html)`. */
function HtmlFile({ path }: { path: string }) {
  const [html, setHtml] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void window.agentherd.docs?.readHtml(path).then((t) => {
      if (live) setHtml(t ?? null);
    });
    return () => {
      live = false;
    };
  }, [path]);
  if (html === undefined) return <div className="ah-doc-wait">正在读…</div>;
  if (html === null) return <div className="ah-doc-missing">HTML 文件读不到：{path}</div>;
  return <HtmlFrame html={html} label="HTML" onOpen={() => window.agentherd.docs?.open(path)} />;
}

function Picture({
  src,
  alt,
  base,
  root,
}: {
  src: string;
  alt: string;
  base: string;
  root: string;
}) {
  const target = docTarget(src, base, root);
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const path = target?.kind === "file" ? target.path : undefined;
  useEffect(() => {
    if (path === undefined) return;
    let live = true;
    void window.agentherd.docs?.readImage(path).then((u) => {
      if (live) setUrl(u ?? null);
    });
    return () => {
      live = false;
    };
  }, [path]);
  if (target?.kind === "web") {
    return (
      <a href={target.url} target="_blank" rel="noreferrer">
        🖼️ {alt || "网络图片"}（在浏览器里看）
      </a>
    );
  }
  if (path !== undefined && /\.html?$/i.test(path)) return <HtmlFile path={path} />;
  if (path === undefined) return <span className="ah-doc-missing">🖼️ {alt}</span>;
  if (url === undefined) return <span className="ah-doc-wait">图片加载中…</span>;
  if (url === null) return <span className="ah-doc-missing">图片找不到：{src}</span>;
  return (
    <figure className="ah-doc-pic">
      <button
        type="button"
        onClick={() => window.agentherd.docs?.open(path)}
        title="点一下用预览打开"
      >
        <img src={url} alt={alt} />
      </button>
      {alt !== "" && <figcaption>{alt}</figcaption>}
    </figure>
  );
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  if (lang === "html") return <HtmlFrame html={code} label="HTML" />;
  if (lang === "svg") {
    return (
      <figure className="ah-doc-pic ah-doc-svg">
        <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(code)}`} alt="图" />
      </figure>
    );
  }
  return <PlainCode lang={lang} code={code} />;
}

/** A code block; in colour once shiki has drawn it, plain until then or when it cannot. */
function PlainCode({ lang, code }: { lang: string; code: string }) {
  const [html, setHtml] = useState<string | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setHtml(undefined);
    void highlight(code, lang).then((h) => {
      if (live) setHtml(h);
    });
    return () => {
      live = false;
    };
  }, [code, lang]);
  return (
    <div className="ah-doc-code">
      <div className="ah-doc-code-bar">
        <span>{lang === "" ? "文本" : lang}</span>
        <CopyButton text={code} />
      </div>
      {html === undefined ? (
        <pre>
          <code>{code}</code>
        </pre>
      ) : (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: shiki escapes the code; only its own spans are HTML
        <div className="ah-doc-shiki" dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  );
}

/**
 * The dashes on the right of an article, one per heading (wider for the top level). Hovering
 * shows the headings; a click scrolls there; the heading in view is marked.
 */
function DocToc({ headings, scroll }: { headings: DocHeading[]; scroll: HTMLDivElement | null }) {
  const [current, setCurrent] = useState<string | undefined>(headings[0]?.id);
  useEffect(() => {
    if (scroll === null) return;
    const look = () => {
      const top = scroll.getBoundingClientRect().top + 90;
      let at = headings[0]?.id;
      for (const h of headings) {
        const el = document.getElementById(h.id);
        if (el !== null && el.getBoundingClientRect().top <= top) at = h.id;
      }
      setCurrent(at);
    };
    look();
    scroll.addEventListener("scroll", look, { passive: true });
    return () => scroll.removeEventListener("scroll", look);
  }, [scroll, headings]);
  const go = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <nav className="ah-doc-toc" aria-label="目录">
      <div className="ah-doc-toc-dashes">
        {headings.map((h) => (
          <span key={h.key} className={`l${h.level}${h.id === current ? " on" : ""}`} />
        ))}
      </div>
      <div className="ah-doc-toc-list">
        {headings.map((h) => (
          <button
            key={h.key}
            type="button"
            className={`l${h.level}${h.id === current ? " on" : ""}`}
            onClick={() => go(h.id)}
          >
            {h.text}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function DocReader({
  doc,
  root,
  onOpenDoc,
  onPin,
  onEdit,
}: {
  doc: DocView;
  root: string;
  onOpenDoc(id: string): void;
  onPin(on: boolean): void;
  onEdit?(): void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const headings = docHeadings(doc.body);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new article starts at its top
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
  }, [doc.id]);
  const heading =
    (Tag: "h2" | "h3" | "h4") =>
    ({ children }: { children?: ReactNode }) => <Tag id={slug(textOf(children))}>{children}</Tag>;
  const meta = [
    doc.by,
    doc.meta.agent,
    doc.created === undefined ? undefined : `写于 ${doc.created}`,
    `更新于 ${whenText(doc.updated)}`,
    readingText(doc.chars),
    doc.versions > 1 ? `${doc.versions} 个版本` : undefined,
  ].filter((x): x is string => x !== undefined && x !== "");
  return (
    <div className="ah-doc-reader">
      <div className="ah-doc-topbar">
        <div className="ah-doc-crumb">
          {doc.folder === "" ? "文档" : doc.folder.split("/").join(" / ")}
          <span>/</span>
          <b>{doc.title}</b>
        </div>
        <div className="ah-doc-tools">
          {onEdit !== undefined && (
            <button type="button" className="primary" onClick={onEdit}>
              <PenLine size={14} />
              编辑
            </button>
          )}
          <button type="button" onClick={() => onPin(!doc.pinned)}>
            {doc.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            {doc.pinned ? "取消置顶" : "置顶"}
          </button>
          <button type="button" onClick={() => window.agentherd.docs?.reveal(doc.path)}>
            <FolderOpen size={14} />在 Finder 中显示
          </button>
          <CopyButton text={doc.body} />
        </div>
      </div>
      {headings.length >= 3 && <DocToc headings={headings} scroll={scrollEl} />}
      <div
        className="ah-doc-scroll"
        ref={(el) => {
          scroll.current = el;
          setScrollEl(el);
        }}
      >
        <article className="ah-doc">
          <h1 className="ah-doc-title">{doc.title}</h1>
          <div className="ah-doc-meta">
            {doc.draft && <span className="ah-doc-draft">还在写</span>}
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          {doc.meta.tags.length > 0 && (
            <div className="ah-doc-tags">
              {doc.meta.tags.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          )}
          {doc.summary !== undefined && (
            <div className="ah-doc-summary">
              <b>结论</b>
              {doc.summary}
            </div>
          )}
          {doc.problems.length > 0 && (
            <div className="ah-doc-problems">
              <TriangleAlert size={14} />
              <div>
                这篇有 {doc.problems.length} 处没写好，可以让主管叫写它的任务改：
                <ul>
                  {doc.problems.slice(0, 8).map((p) => (
                    <li key={`${p.line}:${p.text}`}>
                      {p.line === undefined ? "" : `第 ${p.line} 行：`}
                      {p.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div className="ah-doc-body">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: heading("h2"),
                h2: heading("h2"),
                h3: heading("h3"),
                h4: heading("h4"),
                a: ({ href, children }: ComponentProps<"a">) => {
                  const target = docTarget(href ?? "", doc.base, root);
                  const click = (e: { preventDefault(): void }) => {
                    if (target === undefined || target.kind === "web") return;
                    e.preventDefault();
                    if (target.kind === "doc") onOpenDoc(target.id);
                    else if (target.kind === "file") window.agentherd.docs?.open(target.path);
                    else
                      document
                        .getElementById(slug(target.id))
                        ?.scrollIntoView({ behavior: "smooth" });
                  };
                  return (
                    <a
                      href={target?.kind === "web" ? target.url : "#"}
                      target="_blank"
                      rel="noreferrer"
                      onClick={click}
                    >
                      {children}
                    </a>
                  );
                },
                img: ({ src, alt }: ComponentProps<"img">) => (
                  <Picture
                    src={typeof src === "string" ? src : ""}
                    alt={alt ?? ""}
                    base={doc.base}
                    root={root}
                  />
                ),
                table: ({ children }: ComponentProps<"table">) => (
                  <div className="ah-doc-table">
                    <table>{children}</table>
                  </div>
                ),
                pre: ({ children }: ComponentProps<"pre">) => {
                  const child = Children.toArray(children)[0] as
                    | ReactElement<{ className?: string; children?: ReactNode }>
                    | undefined;
                  const lang =
                    /language-([\w+-]+)/.exec(child?.props.className ?? "")?.[1]?.toLowerCase() ??
                    "";
                  const code = textOf(child?.props.children).replace(/\n$/, "");
                  return <CodeBlock lang={lang} code={code} />;
                },
                code: ({ children }: ComponentProps<"code">) => (
                  <code className="ah-doc-inline">{children}</code>
                ),
              }}
            >
              {doc.body}
            </ReactMarkdown>
          </div>
        </article>
      </div>
    </div>
  );
}
