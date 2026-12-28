'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { labelOf, watchOf, type IPowerUsage } from '@/lib/classView/usage';
import { ActivationIcon } from '../Icons';
import ActivationLabelHandles from './handles';
import '@/styles/components/activationLabel.scss';

interface IProps {
  usage: IPowerUsage;
  /** Shown when nothing says how it is used; without it, renders nothing. */
  emptyText?: string;
}

/** Mark plus the activation in words. Only spans: it lives inside buttons. */
const ActivationLabel = ({ usage, emptyText }: IProps) => {
  const handles = useCssHandles(ActivationLabelHandles);
  const { text, marks } = labelOf(usage);
  if (!text && !emptyText) return null;
  return (
    <span className={handles.actLabel}>
      {marks.length > 0 && (
        <span className={handles.actMarks} aria-hidden="true">
          {marks.map((mark) => (
            <ActivationIcon
              key={mark.kind}
              kind={mark.kind}
              resources={mark.resources}
            />
          ))}
        </span>
      )}
      <span>{text || emptyText}</span>
    </span>
  );
};

/** The trigger in one line, when the player decides something. */
export const ActivationWatch = ({ usage }: { usage: IPowerUsage }) => {
  const handles = useCssHandles(ActivationLabelHandles);
  const watch = watchOf(usage);
  if (!watch) return null;
  return (
    <span className={handles.actWatch}>
      <span className={handles.actWatchName}>{watch.label}:</span> {watch.text}
    </span>
  );
};

export default ActivationLabel;
