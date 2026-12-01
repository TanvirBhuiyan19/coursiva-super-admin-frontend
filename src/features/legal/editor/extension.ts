// The editor extensions of a legal section: the body (variable chips and Markdown tables) and the "In short" line.
import { MD_TABLE, MarkdownTableNode } from './TableNode';
import { VARIABLE, VariableNode } from './VariableNode';

export const LEGAL_EDITOR = { nodes: [VariableNode, MarkdownTableNode], transformers: [VARIABLE, MD_TABLE] } as const;
/** The "In short" line: plain text with variable chips only (InlineEditor imports `{{tokens}}` with VARIABLE). */
export const LEGAL_SUMMARY = { nodes: [VariableNode], transformers: [VARIABLE] } as const;
