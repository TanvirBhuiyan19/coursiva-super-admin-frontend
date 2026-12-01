// A GFM table block in the legal editor (decorator of MarkdownTableNode): its Markdown, edited as text.
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNodeByKey, type NodeKey } from 'lexical';
import { useId } from 'react';
import { useT } from '../i18n';
import { $isMarkdownTableNode } from './TableNode';

export function TableBlock({ nodeKey, markdown }: { nodeKey: NodeKey; markdown: string }) {
  const t = useT();
  const [editor] = useLexicalComposerContext();
  const id = useId();
  return (
    <div className="rte-mdtable">
      <label className="rte-mdtable-label" htmlFor={id}>
        {t('tableBlock.label')}
      </label>
      <textarea
        id={id}
        className="rte-mdtable-input"
        defaultValue={markdown}
        readOnly={!editor.isEditable()}
        rows={Math.min(14, markdown.split('\n').length + 1)}
        spellCheck={false}
        onChange={(e) => {
          const next = e.target.value;
          editor.update(() => {
            const node = $getNodeByKey(nodeKey);
            if ($isMarkdownTableNode(node)) node.setMarkdown(next);
          });
        }}
      />
      <span className="rte-mdtable-hint">{t('tableBlock.hint')}</span>
    </div>
  );
}
