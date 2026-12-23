'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import HeritageTag from '@/components/HeritageTag';
import Spinner from '@/components/Spinner';
import GrantKeepHandles from './handles';
import '@/styles/components/grantKeep.scss';

export interface IKeepItem {
  key: string;
  name: string;
  detail: string;
  /** The new race gives it on its own. */
  duplicate?: boolean;
}

interface IProps {
  /** A player only reads what goes; the staff marks what stays. */
  staff: boolean;
  items: IKeepItem[];
  dropped: ReadonlySet<string>;
  onToggle: (key: string) => void;
  /** Grants the staff cannot carry over from here. */
  lost: string[];
  /** Some grant can be carried over as a hand-added ability. */
  carried: boolean;
  /** The stored speed is still being read. */
  wait?: 'loading' | 'failed';
  onRetry: () => void;
}

const list = (names: string[]) =>
  names.join(', ').replace(/, ([^,]*)$/, ' e $1');

/** What becomes of the staff grants when the sheet changes race. */
const GrantKeep = ({
  staff,
  items,
  dropped,
  onToggle,
  lost,
  carried,
  wait,
  onRetry,
}: IProps) => {
  const handles = useCssHandles(GrantKeepHandles);

  if (!staff) {
    return (
      <p className={handles.sheetKeepWarn} role="status">
        <b>Você perde o que a staff concedeu.</b> Saem {list(lost)}. Só a staff
        pode conceder de novo.
      </p>
    );
  }

  const out = items.filter((item) => dropped.has(item.key)).length;

  return (
    <div className={handles.sheetKeep}>
      {lost.length > 0 && (
        <p className={handles.sheetKeepWarn} role="status">
          <b>As concessões saem na troca.</b> Saem {list(lost)}. Na criação não
          dá para levá-las: acrescente à mão depois de aprovar a ficha.
        </p>
      )}
      {wait === 'loading' && <Spinner>Lendo o deslocamento definido…</Spinner>}
      {wait === 'failed' && (
        <p className={handles.sheetKeepWarn} role="alert">
          O deslocamento definido não carregou.{' '}
          <button type="button" onClick={onRetry}>
            Tentar de novo
          </button>
        </p>
      )}
      {items.length > 0 && (
        <fieldset>
          <legend className={handles.sheetKeepLegend}>
            Da staff, o que fica na ficha nova{' '}
            <HeritageTag tone={out > 0 ? 'warning' : 'accent'}>
              {out > 0
                ? `${out} ${out === 1 ? 'sai' : 'saem'}, ${items.length - out} ${items.length - out === 1 ? 'fica' : 'ficam'}`
                : 'ficam todas'}
            </HeritageTag>
          </legend>
          <ul className={handles.sheetKeepList}>
            {items.map((item) => (
              <li key={item.key}>
                <label>
                  <input
                    type="checkbox"
                    checked={!dropped.has(item.key)}
                    onChange={() => onToggle(item.key)}
                  />
                  <span>
                    <b>{item.name}</b>
                    <small>{item.detail}</small>
                  </span>
                  {item.duplicate && (
                    <HeritageTag>A raça nova já tem</HeritageTag>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {carried && (
        <p className={handles.sheetKeepNote}>
          Saem as habilidades da mestiçagem que não foram concedidas. As que
          ficam entram como habilidades da ficha, acrescentadas à mão. Ficha
          aprovada: atributos, perícias e idiomas você ajusta à mão.
        </p>
      )}
    </div>
  );
};

export default GrantKeep;
