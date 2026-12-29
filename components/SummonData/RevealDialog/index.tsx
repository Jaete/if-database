'use client';

import type { ISummonView } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { hiddenFormIds, lineageOf } from '@/lib/summon/tree';
import InlineNotice from '../../InlineNotice';
import Modal from '../../Modal';
import RevealDialogHandles from './handles';

interface IProps {
  summon: ISummonView;
  formId: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const list = (items: string[]) => new Intl.ListFormat('pt-BR').format(items);

/** Says what shows, what stays secret and what revealing does not do. */
const RevealDialog = ({ summon, formId, busy, onConfirm, onClose }: IProps) => {
  const handles = useCssHandles(RevealDialogHandles);
  // Escape closes this dialog only, never the drawer behind it.
  useEscapeLayer(true, onClose);
  const { forms } = summon;
  const form = forms.find((f) => f.id === formId);
  if (!form) return null;

  const before = hiddenFormIds(forms);
  const after = hiddenFormIds(
    forms.map((f) => (f.id === formId ? { ...f, hidden: false } : f))
  );
  const along = forms.filter(
    (f) => f.id !== formId && before.has(f.id) && !after.has(f.id)
  );
  const still = forms.filter(
    (f, i) =>
      f.id !== formId &&
      f.hidden &&
      lineageOf(forms, i).some((a) => a.id === formId)
  );
  const links = [form, ...along].reduce(
    (total, f) => total + (summon.formUsage?.[f.id] ?? 0),
    0
  );

  return (
    <Modal isOpen onClose={onClose} title={`Revelar ${form.name}?`}>
      <div className={handles.summonReveal}>
        <p>
          {form.name} passa a aparecer para todos os jogadores no catálogo
          {summon.status === 'draft' ? ', quando a espécie for publicada' : ''}.
        </p>
        <dl className={handles.summonRevealList}>
          <div>
            <dt>Passa a aparecer</dt>
            <dd>
              Nome, imagem, ficha, como evolui, e as habilidades, a produção e
              os drops dela.
              {along.length > 0 &&
                ` Vem junto: ${list(along.map((f) => f.name))}.`}
            </dd>
          </div>
          <div>
            <dt>Continua secreto</dt>
            <dd>
              As notas da staff
              {still.length > 0 &&
                ` e ${list(still.map((f) => f.name))}, com a própria marca de oculta`}
              .
            </dd>
          </div>
          {links > 0 && (
            <div>
              <dt>Muda em vínculos</dt>
              <dd>
                {links === 1 ? '1 vínculo usa' : `${links} vínculos usam`} esta
                forma: o jogador passa a ver a forma real.
              </dd>
            </div>
          )}
        </dl>
        <div className={handles.summonCondition}>
          <b>Revelar não dá a mutação a ninguém.</b>
          <p>
            Para obtê-la, o animal ainda precisa cumprir a condição, que os
            jogadores vão ler assim:
          </p>
          {form.evolution ? (
            <blockquote>{form.evolution}</blockquote>
          ) : (
            <InlineNotice tone="info">
              O campo “Como evolui” está vazio. Os jogadores verão a forma sem
              nenhuma condição.
            </InlineNotice>
          )}
        </div>
        <div className={handles.summonRevealActions}>
          <button
            type="button"
            className={handles.summonRevealCancel}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={handles.summonRevealConfirm}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Revelando...' : 'Revelar para todos'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default RevealDialog;
