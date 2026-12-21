'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { ICatalog, IEffectView } from '@/lib/itemCatalog';
import { SCOPES, SCOPE_LABELS } from '@/lib/itemFormat';
import { AlertIcon, TrashIcon } from '../../Icons';
import ConfirmModal from '../../ConfirmModal';
import ItemButton from '../../ItemButton';
import ItemField from '../../ItemField';
import ItemFxBuilder from '../../ItemFxBuilder';
import Modal from '../../Modal';
import EditorHandles from '../ItemEditor/handles';
import { useEffectEditor } from './useEffectEditor';
import ItemEffectEditorHandles from './handles';
import '@/styles/components/itemEditor.scss';

interface IProps {
  // `null`: efeito novo.
  effect: IEffectView | null;
  catalog: ICatalog;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
  onReleased: () => void | Promise<void>;
}

/**
 * O editor de efeito nomeado: nome, escopo, o texto da regra e a mecânica
 * opcional. O texto é o que o jogador lê; a mecânica só ajuda a ficha a
 * calcular. O mesmo nome em escopos diferentes são dois efeitos.
 */
const EffectEditor = ({
  effect,
  catalog,
  onClose,
  onSaved,
  onReleased,
}: IProps) => {
  const handles = useCssHandles(ItemEffectEditorHandles);
  const shared = useCssHandles(EditorHandles);
  const ed = useEffectEditor({ effect, catalog, onSaved, onClose, onReleased });
  const err = (key: string) => (ed.tried ? (ed.errors[key] ?? null) : null);
  const rel = (field: string) => ({
    curated: ed.isCurated(field),
    onRelease: () => void ed.release(field),
  });

  return (
    <>
      <Modal
        isOpen
        onClose={onClose}
        variant="sheet"
        className={shared.itemEdModalMd}
        eyebrow={effect ? 'Editar efeito' : 'Novo efeito'}
        title={ed.name || 'Efeito sem nome'}
      >
        <div className={handles.itemFxEd}>
          <div className={shared.itemEdGrid2}>
            <ItemField
              label="Nome"
              htmlFor="item-fx-name"
              required
              error={err('name')}
              {...rel('name')}
            >
              <input
                id="item-fx-name"
                value={ed.name}
                autoFocus={!effect}
                onChange={(e) => ed.setName(e.target.value)}
              />
            </ItemField>
            <ItemField
              label="Escopo"
              required={!effect}
              error={err('scope')}
              hint={
                effect
                  ? 'O escopo faz parte da chave do efeito e não muda depois de criado.'
                  : 'Em quais equipamentos o efeito aparece. O mesmo nome em outro escopo é outro efeito.'
              }
            >
              <div
                className={handles.itemFxEdScopes}
                role="group"
                aria-label="Escopo"
              >
                {SCOPES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={handles.itemFxEdChip}
                    aria-pressed={ed.scope === s}
                    disabled={!!effect}
                    onClick={() => ed.setScope(s)}
                  >
                    {SCOPE_LABELS[s]}
                  </button>
                ))}
              </div>
            </ItemField>
            <ItemField
              className={shared.itemEdSpanAll}
              label="Texto da regra"
              htmlFor="item-fx-text"
              required
              hint="É o que o jogador lê. A mecânica abaixo só ajuda a ficha a calcular."
              error={err('description')}
              {...rel('description')}
            >
              <textarea
                id="item-fx-text"
                value={ed.description}
                onChange={(e) => ed.setDescription(e.target.value)}
              />
            </ItemField>
          </div>

          <section className={shared.itemEdSec}>
            <h3 className={shared.itemEdSecTitle}>Mecânica (opcional)</h3>
            <p className={shared.itemEdHint}>
              Preencha só o que a ficha consegue aplicar sozinha. O resto fica
              no texto.
            </p>
            <ItemField label="" {...rel('mechanics')}>
              <ItemFxBuilder
                effects={ed.mechanics}
                onChange={ed.setMechanics}
                showErrors={ed.tried}
              />
            </ItemField>
          </section>

          <section className={shared.itemEdSec}>
            <h3 className={shared.itemEdSecTitle}>Usado por</h3>
            <p className={handles.itemFxEdUsed}>
              {effect?.usedBy.length
                ? `${effect.usedBy.map((u) => u.name).join(', ')}. Mudanças aqui aparecem em todos.`
                : 'Nenhum item usa este efeito ainda.'}
            </p>
          </section>
        </div>

        <div className={shared.itemEdFoot}>
          <div className={shared.itemEdFootGrow}>
            {ed.submitError ? (
              <span className={shared.itemEdFootError} role="alert">
                <AlertIcon />
                {ed.submitError}
              </span>
            ) : ed.tried && ed.errorCount ? (
              <span className={shared.itemEdFootError} role="alert">
                <AlertIcon />
                {ed.errorCount}{' '}
                {ed.errorCount === 1 ? 'campo precisa' : 'campos precisam'} de
                atenção
              </span>
            ) : (
              <span className={shared.itemEdFootNote} role="status">
                {ed.notice ??
                  (effect
                    ? `Chave: ${effect.key}${effect.isApp ? ' · criado pela staff' : ' · tópico t280'}`
                    : 'A chave sai do escopo e do nome.')}
              </span>
            )}
          </div>
          {effect && (
            <ItemButton
              variant="ghost"
              icon={<TrashIcon />}
              onClick={ed.askDelete}
            >
              Excluir
            </ItemButton>
          )}
          <ItemButton onClick={onClose}>Cancelar</ItemButton>
          <ItemButton
            variant="primary"
            disabled={ed.saving}
            onClick={() => void ed.save()}
          >
            {ed.saving
              ? 'Salvando…'
              : effect
                ? 'Salvar efeito'
                : 'Criar efeito'}
          </ItemButton>
        </div>
      </Modal>
      {ed.confirmDelete && (
        <ConfirmModal
          isOpen
          title={`Excluir ${effect?.name}?`}
          message={
            effect?.isApp
              ? 'O efeito é apagado de vez.'
              : 'O efeito sai do catálogo e a importação do fórum não o traz de volta.'
          }
          confirmLabel="Excluir efeito"
          onConfirm={() => void ed.remove()}
          onClose={() => ed.setConfirmDelete(false)}
        />
      )}
    </>
  );
};

export default EffectEditor;
