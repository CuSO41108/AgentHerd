// Editing one article in place on the 文档 page (ADR 0108). Milkdown's Crepe edits the body as
// Markdown, so what is saved is still a plain Markdown file agents can read and write.
// Title and conclusion are fields of their own (they live in the YAML).

import "@milkdown/crepe/theme/common/style.css";
import type { DocView } from "@agentherd/host/api";
import { Crepe } from "@milkdown/crepe";
import { useCallback, useEffect, useRef, useState } from "react";
import { docTarget } from "../docs";
import { call } from "../store";

/** Chinese labels for Crepe's slash menu and image block. */
const LABELS = {
  [Crepe.Feature.Placeholder]: {
    text: "输入文字，或者打 / 插入标题、列表、表格…",
    mode: "block" as const,
  },
  [Crepe.Feature.BlockEdit]: {
    textGroup: {
      label: "文字",
      text: { label: "正文" },
      h1: { label: "标题 1" },
      h2: { label: "标题 2" },
      h3: { label: "标题 3" },
      h4: null,
      h5: null,
      h6: null,
      quote: { label: "引用" },
      divider: { label: "分割线" },
    },
    listGroup: {
      label: "列表",
      bulletList: { label: "无序列表" },
      orderedList: { label: "有序列表" },
      taskList: { label: "待办" },
    },
    advancedGroup: {
      label: "其他",
      image: { label: "图片" },
      codeBlock: { label: "代码块" },
      table: { label: "表格" },
      math: null,
    },
  },
  [Crepe.Feature.ImageBlock]: {
    blockUploadPlaceholderText: "或者粘贴图片地址",
    blockCaptionPlaceholderText: "写一句图片说明",
    inlineUploadPlaceholderText: "或者粘贴图片地址",
    blockUploadButton: "选图片",
    inlineUploadButton: "选图片",
    blockConfirmButton: "好",
    inlineConfirmButton: "好",
  },
};

/** The parts of an edit that are not the body. */
export interface DocDraft {
  title: string;
  summary: string;
}

export function DocEditor({
  doc,
  root,
  onSaved,
  onCancel,
}: {
  doc: DocView;
  root: string;
  onSaved(next: DocView): void;
  onCancel(): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const crepe = useRef<Crepe | undefined>(undefined);
  const [draft, setDraft] = useState<DocDraft>({ title: doc.title, summary: doc.summary ?? "" });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor is made once per article
  useEffect(() => {
    const el = host.current;
    if (el === null) return;
    const editor = new Crepe({
      root: el,
      defaultValue: doc.body,
      features: {
        [Crepe.Feature.AI]: false,
        [Crepe.Feature.TopBar]: false,
        [Crepe.Feature.Latex]: false,
        [Crepe.Feature.CodeMirror]: false,
      },
      featureConfigs: {
        ...LABELS,
        [Crepe.Feature.ImageBlock]: {
          ...LABELS[Crepe.Feature.ImageBlock],
          // Pictures beside the article are read by main; the Markdown keeps its own path.
          proxyDomURL: async (url: string) => {
            const target = docTarget(url, doc.base, root);
            if (target?.kind !== "file") return url;
            return (await window.agentherd.docs?.readImage(target.path)) ?? url;
          },
        },
      },
    });
    editor.on((listen) => {
      listen.markdownUpdated((_ctx, next, prev) => {
        if (next !== prev) setDirty(true);
      });
    });
    crepe.current = editor;
    void editor.create().then(() => {
      el.querySelector<HTMLElement>(".ProseMirror")?.focus();
    });
    return () => {
      crepe.current = undefined;
      void editor.destroy();
    };
  }, [doc.id]);

  const save = useCallback(async () => {
    const editor = crepe.current;
    if (editor === undefined || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const next = await call((h) =>
        h.saveDoc(doc.id, {
          title: draft.title,
          summary: draft.summary,
          body: editor.getMarkdown(),
          since: doc.updated,
        }),
      );
      if (next !== undefined) onSaved(next);
    } catch (err) {
      setError((err as Error).message.replace(/^Error: /, ""));
    } finally {
      setSaving(false);
    }
  }, [doc.id, doc.updated, draft, onSaved, saving]);

  const changed = dirty || draft.title !== doc.title || draft.summary !== (doc.summary ?? "");
  const cancel = useCallback(() => {
    if (changed && !window.confirm("改的内容还没保存，确定不要了吗？")) return;
    onCancel();
  }, [changed, onCancel]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      } else if (
        e.key === "Escape" &&
        document.querySelector(".milkdown-slash-menu[data-show='true']") === null
      ) {
        cancel();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [save, cancel]);

  return (
    <div className="ah-doc-reader">
      <div className="ah-doc-topbar">
        <div className="ah-doc-crumb">
          {doc.folder === "" ? "文档" : doc.folder.split("/").join(" / ")}
          <span>/</span>
          <b>{draft.title || "未命名"}</b>
          <span className={`ah-doc-editing${changed ? " dirty" : ""}`}>
            {changed ? "编辑中 · 有改动没保存" : "编辑中"}
          </span>
        </div>
        <div className="ah-doc-tools">
          <button type="button" onClick={cancel}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={saving || !changed}
            onClick={() => void save()}
          >
            {saving ? "保存中…" : "保存"}
            <kbd>⌘S</kbd>
          </button>
        </div>
      </div>
      <div className="ah-doc-scroll">
        <article className="ah-doc ah-doc-editor">
          {error !== undefined && <div className="ah-doc-edit-error">{error}</div>}
          <textarea
            className="ah-doc-title ah-doc-title-input"
            rows={1}
            value={draft.title}
            placeholder="标题"
            onChange={(e) => setDraft({ ...draft, title: e.target.value.replace(/\n/g, "") })}
          />
          <div className="ah-doc-summary ah-doc-summary-edit">
            <b>结论</b>
            <textarea
              rows={2}
              value={draft.summary}
              placeholder="一两句话写清结论（可以不填）"
              onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
            />
          </div>
          <div className="ah-doc-body" ref={host} />
        </article>
      </div>
    </div>
  );
}
