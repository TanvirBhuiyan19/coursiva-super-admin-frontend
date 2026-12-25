// A compact single-paragraph field on Lexical: plain text plus the inline nodes of a field-specific extension (the legal
// editor's {{variable}} chips), stored as plain text. No formatting and no paragraphs: Enter does nothing, pasted line
// breaks become spaces, and text matching an extension's text-match transformer (e.g. `{{key}}`) becomes its node.
// The stored value is the root's text content, so a node's getTextContent() is what it saves as.
// Not exported from './index' (it loads Lexical eagerly): import it from '@/components/editor/InlineEditor' in screens
// that already load the editor. Keep the two apps' copies identical.
import { HistoryExtension } from '@lexical/history';
import type { TextMatchTransformer } from '@lexical/markdown';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { RichTextExtension } from '@lexical/rich-text';
import { mergeRegister } from '@lexical/utils';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  CLEAR_HISTORY_COMMAND,
  COMMAND_PRIORITY_HIGH,
  defineExtension,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  INSERT_LINE_BREAK_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  KEY_ENTER_COMMAND,
  LineBreakNode,
  OUTDENT_CONTENT_COMMAND,
  PASTE_COMMAND,
  RootNode,
  TextNode,
  type EditorThemeClasses,
  type LexicalNode,
} from 'lexical';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { useT } from './i18n';
import type { RichTextEditorProps } from './types';
import './editor.css';

const THEME: EditorThemeClasses = { paragraph: 'rte-p' };
/** Updates tagged with this come from the `value` prop, not the user: they don't call `onChange`. */
const SYNC_TAG = 'rte-sync';

export type InlineEditorProps = Omit<RichTextEditorProps, 'features' | 'handle' | 'minHeight'>;

/** One line of text: runs of whitespace that contain a line break become one space. */
const oneLine = (text: string) => text.replace(/[^\S\r\n]*[\r\n]+\s*/g, ' ');

const textMatchers = (props: InlineEditorProps): TextMatchTransformer[] =>
  (props.extensions?.transformers ?? []).filter((t): t is TextMatchTransformer => t.type === 'text-match' && !!t.importRegExp);

/** Replaces every match of the transformers in `node` (left to right) with the transformer's node. */
function $importMatches(node: TextNode, matchers: readonly TextMatchTransformer[]) {
  let current: TextNode | undefined = node;
  while (current) {
    const text: string = current.getTextContent();
    let best: { t: TextMatchTransformer; m: RegExpMatchArray; start: number } | null = null;
    for (const t of matchers) {
      const m: RegExpMatchArray | null = t.importRegExp ? text.match(t.importRegExp) : null;
      if (m?.index != null && (!best || m.index < best.start)) best = { t, m, start: m.index };
    }
    if (!best?.t.replace) return;
    const start: number = best.start;
    const end: number = start + best.m[0].length;
    const parts: TextNode[] = start === 0 ? current.splitText(end) : current.splitText(start, end);
    const target: TextNode | undefined = start === 0 ? parts[0] : parts[1];
    const rest: TextNode | undefined = start === 0 ? parts[1] : parts[2];
    if (!target) return;
    best.t.replace(target, best.m);
    current = rest;
  }
}

/** Loads `value` as one paragraph of text with the extension's nodes. */
function $load(value: string, matchers: readonly TextMatchTransformer[]) {
  const root = $getRoot();
  root.clear();
  const p = $createParagraphNode();
  root.append(p);
  const text = oneLine(value);
  if (!text) return;
  const node = $createTextNode(text);
  p.append(node);
  $importMatches(node, matchers);
}

/** The inline leaves of a block (lists, quotes and headings flattened). */
const leaves = (node: LexicalNode): LexicalNode[] =>
  $isElementNode(node) && !node.isInline() ? node.getChildren().flatMap(leaves) : [node];

export default function InlineEditor(props: InlineEditorProps) {
  const [setup] = useState(() => {
    const matchers = textMatchers(props);
    const initial = props.value;
    const extension = defineExtension({
      name: '@coursiva/inline-text',
      namespace: 'coursiva-inline',
      theme: THEME,
      nodes: [...(props.extensions?.nodes ?? [])],
      editable: !props.disabled,
      $initialEditorState: () => $load(initial, matchers),
      onError: (error) => console.error(error),
      dependencies: [RichTextExtension, HistoryExtension],
    });
    return { matchers, extension, initial };
  });
  return (
    <LexicalExtensionComposer extension={setup.extension} contentEditable={null}>
      <Body {...props} matchers={setup.matchers} initial={setup.initial} />
    </LexicalExtensionComposer>
  );
}

function Body(props: InlineEditorProps & { matchers: TextMatchTransformer[]; initial: string }) {
  const { value, onChange, matchers, disabled = false } = props;
  const t = useT();
  const [editor] = useLexicalComposerContext();
  const last = useRef(props.initial);
  const label = props['aria-label'];
  const labelledBy = props.id && !label ? `${props.id}-label` : undefined;
  const over = props.maxLength != null ? value.length - props.maxLength : 0;

  // A new `value` from outside (a reset) is loaded without being echoed back.
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    editor.update(() => $load(value, matchers), { tag: SYNC_TAG });
    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
  }, [editor, value, matchers]);

  useEffect(() => editor.setEditable(!disabled), [editor, disabled]);

  // Keep the document to one paragraph of unformatted text and inline nodes, whatever arrives (typing, paste, drop).
  useEffect(() => {
    const refuse = () => true;
    return mergeRegister(
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          event?.preventDefault();
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(INSERT_PARAGRAPH_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(INSERT_LINE_BREAK_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(FORMAT_TEXT_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(FORMAT_ELEMENT_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(INDENT_CONTENT_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(OUTDENT_CONTENT_COMMAND, refuse, COMMAND_PRIORITY_HIGH),
      // Paste is plain text only (no HTML, no line breaks).
      editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          const data = 'clipboardData' in event ? event.clipboardData : null;
          if (!data) return false;
          event.preventDefault();
          const text = oneLine(data.getData('text/plain'));
          editor.update(() => {
            const sel = $getSelection();
            if ($isRangeSelection(sel)) sel.insertText(text);
          });
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerNodeTransform(RootNode, (root) => {
        const kids = root.getChildren();
        const only = kids[0];
        if (kids.length === 1 && $isParagraphNode(only) && only.getChildren().every((c) => !$isElementNode(c) || c.isInline())) return;
        const p = $createParagraphNode();
        kids.forEach((k, i) => {
          if (i > 0 && p.getChildrenSize() > 0) p.append($createTextNode(' '));
          p.append(...leaves(k));
        });
        root.clear().append(p);
        p.selectEnd();
      }),
      editor.registerNodeTransform(LineBreakNode, (node) => {
        node.replace($createTextNode(' '));
      }),
      editor.registerNodeTransform(TextNode, (node) => {
        if (!node.isSimpleText()) return;
        if (node.getFormat() !== 0) node.setFormat(0);
        if (node.getStyle()) node.setStyle('');
        if (/[\r\n]/.test(node.getTextContent())) node.setTextContent(oneLine(node.getTextContent()));
        $importMatches(node, matchers);
      }),
    );
  }, [editor, matchers]);

  // A <label for> can't focus a contenteditable: clicking the field's label focuses the editor instead.
  useEffect(() => {
    const el = labelledBy ? document.getElementById(labelledBy) : null;
    if (!el) return undefined;
    const focus = () => editor.focus();
    el.addEventListener('click', focus);
    return () => el.removeEventListener('click', focus);
  }, [editor, labelledBy]);

  return (
    <div className={cx('rte rte--inline', props.className, disabled && 'is-disabled')} data-invalid={props['aria-invalid'] || undefined}>
      <div className="rte-surface">
        <ContentEditable
          id={props.id}
          className="rte-content"
          role="textbox"
          aria-multiline={false}
          aria-label={label}
          aria-labelledby={labelledBy}
          aria-describedby={props['aria-describedby']}
          aria-invalid={props['aria-invalid']}
          aria-placeholder={props.placeholder ?? ''}
          placeholder={<div className="rte-placeholder">{props.placeholder}</div>}
          onBlur={props.onBlur}
        />
      </div>
      {props.extensions?.children}
      <OnChangePlugin
        ignoreSelectionChange
        onChange={(state, _editor, tags) => {
          if (tags.has(SYNC_TAG)) return;
          const text = state.read(() => $getRoot().getTextContent());
          if (text === last.current) return;
          last.current = text;
          onChange(text);
        }}
      />
      {props.maxLength != null && (
        <div className={cx('rte-count', over > 0 && 'is-over')} aria-live={over > 0 ? 'polite' : undefined}>
          {over > 0
            ? t('over', { count: over })
            : t('counter', { count: value.length.toLocaleString(), max: props.maxLength.toLocaleString() })}
        </div>
      )}
    </div>
  );
}
