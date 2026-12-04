'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import UploadImageField from '../../UploadImageField';
import FeedArtsHandles from './handles';
import '@/styles/components/feedArts.scss';

interface IProps {
  id: string;
  /** Arts picked for the topics (`source.images`), up to `max`. */
  value: readonly string[];
  max: number;
  onChange: (next: string[]) => void;
  error?: string | null;
  /** Error of one art, by position. */
  errorAt: (index: number) => string | null;
}

/**
 * Optional arts for the rows of an automatic block: the forum gives no images,
 * so each topic gets always the same art, cycling through the ones picked.
 */
const FeedArts = ({ id, value, max, onChange, error, errorAt }: IProps) => {
  const handles = useCssHandles(FeedArtsHandles);

  return (
    <div className={handles.feedArts} id={id} tabIndex={-1}>
      <p className={handles.feedArtsHint}>
        Sem artes, as linhas mostram só o ícone do bloco. Com artes, cada tópico
        recebe sempre a mesma, revezando entre as escolhidas.
      </p>
      <span className={handles.feedArtsCount} aria-live="polite">
        {value.length}/{max}
      </span>
      {value.map((art, index) => (
        <UploadImageField
          key={`${index}-${art}`}
          id={`${id}-${index}`}
          label={`Arte ${index + 1}`}
          aspect="square"
          value={art}
          error={errorAt(index)}
          onChange={(next) =>
            onChange(
              next
                ? value.map((other, at) => (at === index ? next : other))
                : value.filter((_, at) => at !== index)
            )
          }
        />
      ))}
      {value.length < max && (
        <UploadImageField
          key={`new-${value.length}`}
          id={`${id}-new`}
          label={value.length === 0 ? 'Escolher arte' : 'Adicionar outra arte'}
          aspect="square"
          value=""
          onChange={(next) => next && onChange([...value, next])}
        />
      )}
      {error && (
        <p className={handles.feedArtsHint} role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export default FeedArts;
