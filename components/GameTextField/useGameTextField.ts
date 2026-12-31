'use client';

import { useRef, useState, type ClipboardEvent } from 'react';
import {
  pasteEdit,
  textEdit,
  type ITextEdit,
  type TTextAction,
} from '@/lib/gameText/edit';

export function useGameTextField(
  value: string,
  onChange: (next: string) => void,
  max: number
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState('write');

  const apply = ({ from, to, insert, select }: ITextEdit) => {
    const area = ref.current;
    if (!area || value.length - (to - from) + insert.length > max) return;
    area.focus();
    area.setSelectionRange(from, to);
    // Goes through the browser to keep Ctrl+Z; it fires the `onChange`.
    if (!document.execCommand('insertText', false, insert)) {
      onChange(value.slice(0, from) + insert + value.slice(to));
    }
    requestAnimationFrame(() => area.setSelectionRange(...select));
  };

  const run = (action: TTextAction) => {
    const area = ref.current;
    if (!area) return;
    apply(textEdit(action, value, area.selectionStart, area.selectionEnd));
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData('text/plain');
    const area = event.currentTarget;
    const edit = pasteEdit(
      value,
      area.selectionStart,
      area.selectionEnd,
      pasted,
      max
    );
    if (!edit) return;
    event.preventDefault();
    apply(edit);
  };

  return { ref, mode, setMode, run, onPaste };
}
