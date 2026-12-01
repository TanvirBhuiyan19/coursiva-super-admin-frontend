// Markdown ⇄ editor round trip of legal bodies: `{{tokens}}` become chips and come back unchanged (with their bold /
// italic), GFM tables survive as table blocks, and the standard constructs are untouched.
import { AutoLinkNode, LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import { $convertFromMarkdownString, $convertToMarkdownString } from '@lexical/markdown';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { $getRoot, $isElementNode, createEditor, type LexicalNode } from 'lexical';
import { describe, expect, it } from 'vitest';
import { STANDARD } from '@/components/editor';
import { transformersFor } from '@/components/editor/markdown';
import { $isMarkdownTableNode } from './TableNode';
import { $isVariableNode } from './VariableNode';
import { LEGAL_EDITOR } from './extension';

const transformers = [...LEGAL_EDITOR.transformers, ...transformersFor(STANDARD)];

function load(md: string) {
  const editor = createEditor({
    namespace: 'legal-test',
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode, ...LEGAL_EDITOR.nodes],
    onError: (e) => {
      throw e;
    },
  });
  editor.update(() => $convertFromMarkdownString(md, transformers), { discrete: true });
  return editor;
}

const all = (node: LexicalNode): LexicalNode[] => [node, ...($isElementNode(node) ? node.getChildren().flatMap(all) : [])];

function roundTrip(md: string) {
  const editor = load(md);
  return editor.getEditorState().read(() => {
    const nodes = all($getRoot());
    return {
      md: $convertToMarkdownString(transformers),
      chips: nodes.filter($isVariableNode).map((n) => n.getName()),
      tables: nodes.filter($isMarkdownTableNode).length,
    };
  });
}

describe('legal body Markdown ⇄ chips', () => {
  it('turns every {{token}} into a chip and back, keeping bold around it', () => {
    const md = 'Contact **{{company.legal_name}}** at {{support.email}} or {{ company.phone }} — not {{nope.key}} or {{Bad Key}}.';
    const out = roundTrip(md);
    expect(out.chips).toEqual(['company.legal_name', 'support.email', 'company.phone', 'nope.key']);
    // Whitespace inside braces is normalised; a malformed token stays text.
    expect(out.md).toBe('Contact **{{company.legal_name}}** at {{support.email}} or {{company.phone}} — not {{nope.key}} or {{Bad Key}}.');
  });

  it('keeps headings, lists, links, tables and a table variable on its own line', () => {
    const md = [
      '### A. Parties',
      '',
      '- **Exporter:** the Customer.',
      '- **Importer:** {{company.legal_name}}, see [our DPA](/legal/dpa).',
      '',
      '| Item | Description |',
      '|---|---|',
      '| Subject | Hosting by {{company.name}} |',
      '',
      '{{subprocessors_table}}',
      '',
      'Last line with *{{effective_date}}*.',
    ].join('\n');
    const out = roundTrip(md);
    expect(out.tables).toBe(1);
    expect(out.chips).toEqual(['company.legal_name', 'subprocessors_table', 'effective_date']);
    expect(out.md).toBe(md);
  });
});
