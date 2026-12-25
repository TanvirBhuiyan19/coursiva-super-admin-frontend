// GFM tables in legal bodies (the DPA's annexes, cookie categories): the editor has no table editing, so a table is
// one block holding its Markdown, edited as text and stored unchanged. Without it the rows would be flattened into
// paragraphs and the table lost on save.
import type { MultilineElementTransformer } from '@lexical/markdown';
import { DecoratorNode, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from 'lexical';
import type { JSX } from 'react';
import { TableBlock } from './TableBlock';

type SerializedTableNode = Spread<{ markdown: string }, SerializedLexicalNode>;

export class MarkdownTableNode extends DecoratorNode<JSX.Element> {
  __markdown: string;

  static override getType() {
    return 'legal-md-table';
  }

  static override clone(node: MarkdownTableNode) {
    return new MarkdownTableNode(node.__markdown, node.__key);
  }

  static override importJSON(json: SerializedTableNode) {
    return $createMarkdownTableNode(json.markdown);
  }

  constructor(markdown: string, key?: NodeKey) {
    super(key);
    this.__markdown = markdown;
  }

  override exportJSON(): SerializedTableNode {
    return { ...super.exportJSON(), type: 'legal-md-table', version: 1, markdown: this.__markdown };
  }

  override createDOM() {
    const div = document.createElement('div');
    div.className = 'rte-mdtable-host';
    return div;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return false;
  }

  getMarkdown() {
    return this.getLatest().__markdown;
  }

  setMarkdown(markdown: string) {
    this.getWritable().__markdown = markdown;
  }

  override getTextContent() {
    return this.getLatest().__markdown;
  }

  override decorate() {
    return <TableBlock nodeKey={this.__key} markdown={this.__markdown} />;
  }
}

export const $createMarkdownTableNode = (markdown: string) => new MarkdownTableNode(markdown);
export const $isMarkdownTableNode = (node: LexicalNode | null | undefined): node is MarkdownTableNode => node instanceof MarkdownTableNode;

const ROW = /^\s*\|/;

export const MD_TABLE: MultilineElementTransformer = {
  dependencies: [MarkdownTableNode],
  regExpStart: ROW,
  handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex }) => {
    let end = startLineIndex;
    while (end + 1 < lines.length && ROW.test(lines[end + 1] ?? '')) end++;
    rootNode.append($createMarkdownTableNode(lines.slice(startLineIndex, end + 1).join('\n')));
    return [true, end];
  },
  // Only imported (typing a `|` never turns a paragraph into a table).
  replace: () => false,
  export: (node) => ($isMarkdownTableNode(node) ? node.getMarkdown() : null),
  type: 'multiline-element',
};
