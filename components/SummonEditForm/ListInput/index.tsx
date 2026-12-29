'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import ListInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: string[] | undefined;
  onChange: (next: string[]) => void;
  split: (text: string) => string[];
  join: string;
  placeholder?: string;
}

/**
 * A list typed as one text. The text is kept as typed; `split` says where an
 * item ends.
 */
const ListInput = ({
  label,
  path,
  value,
  onChange,
  split,
  join,
  placeholder,
}: IProps) => {
  const handles = useCssHandles(ListInputHandles);
  const [typed, setTyped] = useState(() => ({
    list: value,
    text: (value ?? []).join(join),
  }));
  // A list that came from elsewhere replaces what was typed.
  if (typed.list !== value) {
    setTyped({ list: value, text: (value ?? []).join(join) });
  }
  return (
    <FieldFrame label={label} path={path}>
      {(aria) => (
        <textarea
          {...aria}
          className={`${handles.smfControl} ${handles.smfArea}`}
          value={typed.text}
          placeholder={placeholder}
          onChange={(e) => {
            const list = split(e.target.value);
            setTyped({ list, text: e.target.value });
            onChange(list);
          }}
        />
      )}
    </FieldFrame>
  );
};

export default ListInput;
