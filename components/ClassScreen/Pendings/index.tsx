'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { editLabel } from '@/lib/classKitEdits/screen';
import { usageValueText } from '@/lib/classKitEdits/usageForm';
import type { IScreen } from '../useClassScreen';
import ScreenHandles from '../handles';
import PendingsHandles from './handles';

interface IProps {
  screen: IScreen;
}

/** Staff only: it exists only when the server put `staff` in the view. */
const Pendings = ({ screen }: IProps) => {
  const handles = useCssHandles(PendingsHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit } = screen;
  const staff = view.staff;
  if (!staff) return null;

  /** "nivel:3", "archetype:x", "stance:x", "power:x", "classe" or a code. */
  const target = (id: string): [string, (() => void) | undefined] => {
    const [kind, value] = id.split(':');
    if (kind === 'nivel') {
      return [
        `Nível ${value}`,
        () => {
          screen.lookAt(Number(value));
          screen.go('niveis');
        },
      ];
    }
    if (kind === 'archetype') {
      const archetype = view.archetypes.find((a) => a.id === value);
      return [archetype?.name ?? value, () => screen.go(`arq-${value}`)];
    }
    if (kind === 'stance') {
      const stance = view.stances.find((s) => s.id === value);
      return [`Postura ${stance?.name ?? value}`, () => screen.go('classe')];
    }
    if (kind === 'classe') return ['Classe', () => screen.go('classe')];
    const item = items.find((i) =>
      kind === 'power' ? i.power.id === value : i.power.staff?.ref === id
    );
    return [
      item?.power.name ?? id,
      item ? () => screen.go(`h-${item.key}`) : undefined,
    ];
  };

  const entry = (id: string, text: string, key: string) => {
    const [label, open] = target(id);
    return (
      <li key={key}>
        <b>{label}</b>
        <p>{text}</p>
        {open && (
          <button type="button" className={shared.csLink} onClick={open}>
            Abrir onde falta
          </button>
        )}
      </li>
    );
  };

  const powerName = (id: string) =>
    items.find((i) => i.power.id === id)?.power.name;
  const words = (field: string, value: string) =>
    usageValueText(field, value, powerName);

  return (
    <>
      <div className={shared.csHead}>
        <div>
          <h2>Pendências</h2>
          <p>
            Só a staff vê esta lista.
            {staff.docVersion ? ` Documento ${staff.docVersion}.` : ''}
          </p>
        </div>
      </div>
      <ul className={handles.csPendList}>
        {staff.pendings.map((p, i) => entry(p.target, p.text, `p${i}`))}
      </ul>
      {!!staff.edits?.length && (
        <>
          <h3 className={shared.csSub}>Editado na tela</h3>
          <ul className={handles.csPendList}>
            {staff.edits.map((e) => (
              <li key={`${e.target}.${e.field}`}>
                <b>{editLabel(view, e)}</b>
                <p>
                  Por {e.by} em{' '}
                  {new Date(e.at).toLocaleDateString('pt-BR', {
                    timeZone: 'America/Sao_Paulo',
                  })}
                  .
                  {e.orphan &&
                    ' Não aplicada: o que foi editado mudou ou saiu do documento.'}
                </p>
                {words(e.field, e.value) !== null && (
                  <>
                    <p>Na tela: {words(e.field, e.value)}</p>
                    <p>No documento: {words(e.field, e.documentValue)}</p>
                  </>
                )}
                {edit?.revert && (
                  <button
                    type="button"
                    className={shared.csLink}
                    onClick={() => edit.revert!(e.target, e.field)}
                  >
                    Voltar ao texto do documento
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {staff.notes.length > 0 && (
        <details className={shared.csFold}>
          <summary>Notas do documento ({staff.notes.length})</summary>
          <ul className={handles.csPendList}>
            {staff.notes.map((n, i) => (
              <li key={i}>
                <b>{n.section}</b>
                <p>{n.text}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
};

export default Pendings;
