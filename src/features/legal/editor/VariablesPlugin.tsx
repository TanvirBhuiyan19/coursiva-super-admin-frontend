// Inside a section body's editor: inserts variables at the caret (the picker) and opens the picker when `{{` is typed.
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $insertNodeToNearestRoot } from '@lexical/utils';
import { $createParagraphNode, $getRoot, $getSelection, $isRangeSelection, $isTextNode } from 'lexical';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { $createVariableNode } from './VariableNode';

export interface VariableInsertHandle {
  /** Inserts `{{key}}` at the caret (dropping a `{{` typed just before it); a table goes in a paragraph of its own. */
  insert: (key: string, block: boolean) => void;
}

const OPENER = '{{';

export function VariablesPlugin({ handle, onTrigger }: { handle: Ref<VariableInsertHandle | null>; onTrigger: () => void }) {
  const [editor] = useLexicalComposerContext();
  const trigger = useRef(onTrigger);
  useEffect(() => {
    trigger.current = onTrigger;
  });

  useImperativeHandle(
    handle,
    () => ({
      insert: (key, block) => {
        editor.update(() => {
          let sel = $getSelection();
          if (!$isRangeSelection(sel)) {
            $getRoot().selectEnd();
            sel = $getSelection();
          }
          if (!$isRangeSelection(sel)) return;
          if (sel.isCollapsed()) {
            const node = sel.anchor.getNode();
            const at = sel.anchor.offset;
            if ($isTextNode(node) && node.getTextContent().slice(0, at).endsWith(OPENER)) {
              node.spliceText(at - OPENER.length, OPENER.length, '', true);
              sel = $getSelection();
            }
          }
          const chip = $createVariableNode(key);
          if (block) {
            const para = $createParagraphNode();
            para.append(chip);
            $insertNodeToNearestRoot(para);
          } else if ($isRangeSelection(sel)) sel.insertNodes([chip]);
        });
        editor.focus();
      },
    }),
    [editor],
  );

  // `{{` typed by the author (not loaded, not undone) opens the picker.
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState, dirtyLeaves, tags }) => {
        if (tags.has('historic') || tags.has('rte-sync') || dirtyLeaves.size === 0) return;
        const typed = editorState.read(() => {
          const sel = $getSelection();
          if (!$isRangeSelection(sel) || !sel.isCollapsed()) return false;
          const node = sel.anchor.getNode();
          return $isTextNode(node) && dirtyLeaves.has(node.getKey()) && node.getTextContent().slice(0, sel.anchor.offset).endsWith(OPENER);
        });
        if (typed) trigger.current();
      }),
    [editor],
  );

  return null;
}
