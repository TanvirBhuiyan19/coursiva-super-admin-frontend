// {{variables}} in the Lexical editor: an inline, non-editable chip per token. Markdown `{{key}}` becomes a chip on
// load (and when typed), a chip exports back to `{{key}}` (with the bold/italic of the text it came from), so the stored
// body is exactly what the server renders.
import type { TextMatchTransformer } from '@lexical/markdown';
import { DecoratorNode, IS_BOLD, IS_ITALIC, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from 'lexical';
import type { JSX } from 'react';
import { VariableChip } from './VariableChip';

/** Same token grammar as the renderers: `{{ key }}`, keys `[a-z0-9_.]`. */
export const TOKEN_SOURCE = String.raw`\{\{\s*([a-z0-9_.]+)\s*\}\}`;

type SerializedVariableNode = Spread<{ name: string; textFormat: number }, SerializedLexicalNode>;

export class VariableNode extends DecoratorNode<JSX.Element> {
  /** The variable key, e.g. `company.legal_name`. */
  __name: string;
  /** Bold / italic bits of the text the token was in. */
  __textFormat: number;

  static override getType() {
    return 'legal-var';
  }

  static override clone(node: VariableNode) {
    return new VariableNode(node.__name, node.__textFormat, node.__key);
  }

  static override importJSON(json: SerializedVariableNode) {
    return $createVariableNode(json.name, json.textFormat);
  }

  constructor(name: string, textFormat = 0, key?: NodeKey) {
    super(key);
    this.__name = name;
    this.__textFormat = textFormat;
  }

  override exportJSON(): SerializedVariableNode {
    return { ...super.exportJSON(), type: 'legal-var', version: 1, name: this.__name, textFormat: this.__textFormat };
  }

  override createDOM() {
    const span = document.createElement('span');
    span.className = 'rte-var-host';
    return span;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return true;
  }

  getName() {
    return this.getLatest().__name;
  }

  /** The token, so copied text and plain-text fallbacks keep it. */
  override getTextContent() {
    return `{{${this.getLatest().__name}}}`;
  }

  /** The Markdown this chip stores. */
  toMarkdown() {
    const { __name: name, __textFormat: format } = this.getLatest();
    const mark = (format & IS_BOLD ? '**' : '') + (format & IS_ITALIC ? '*' : '');
    const close = (format & IS_ITALIC ? '*' : '') + (format & IS_BOLD ? '**' : '');
    return `${mark}{{${name}}}${close}`;
  }

  override decorate() {
    return <VariableChip name={this.__name} nodeKey={this.__key} />;
  }
}

export const $createVariableNode = (name: string, textFormat = 0) => new VariableNode(name, textFormat & (IS_BOLD | IS_ITALIC));
export const $isVariableNode = (node: LexicalNode | null | undefined): node is VariableNode => node instanceof VariableNode;

export const VARIABLE: TextMatchTransformer = {
  dependencies: [VariableNode],
  export: (node) => ($isVariableNode(node) ? node.toMarkdown() : null),
  importRegExp: new RegExp(TOKEN_SOURCE),
  // Typing the closing braces of `{{key}}` turns it into a chip.
  regExp: new RegExp(`${TOKEN_SOURCE}$`),
  replace: (textNode, match) => {
    textNode.replace($createVariableNode(match[1] ?? '', textNode.getFormat()));
  },
  trigger: '}',
  type: 'text-match',
};
