'use client';

import { useState } from 'react';
import type { PortalBlockType } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { PORTAL_BLOCK_DEFS, blockScreen } from '../sections';
import { listDestinations, type PlaceTarget } from '../rows';
import { BLOCK_ICONS } from '../blockMeta';
import { PencilIcon, RowPairIcon, RssIcon } from '../../Icons';
import { AUTO_TITLES } from '../feedSource';
import Modal from '../../Modal';
import SelectField from '../../SelectField';
import PortalEditorHandles from '../handles';
import BlockPickerHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  /** A fixed empty slot: the picker skips the "where" step. */
  slot?: { rowId: string; side: 0 | 1 } | null;
  onClose: () => void;
}

type Pick = PortalBlockType | 'pair';

// The spotlight has no editor form yet (F3): keep it out of the picker.
const TYPES = (Object.keys(PORTAL_BLOCK_DEFS) as PortalBlockType[]).filter(
  (type) => type !== 'spotlight'
);

type Origin = 'manual' | 'auto';

/** Only these can follow the forum: they ask where the items come from. */
const hasOrigin = (pick: Pick): pick is 'quests' | 'news' =>
  pick === 'quests' || pick === 'news';

const PAIR_TEXT = 'Dois blocos lado a lado. Você escolhe o primeiro agora.';

/**
 * "Adicionar bloco": first the type (or "Dupla"), for Aventuras and Notícias
 * the origin of the items, then where it goes (unless the position is fixed by
 * an empty slot).
 */
const BlockPicker = ({ editor, slot, onClose }: IProps) => {
  const handles = useCssHandles(BlockPickerHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;
  const [pick, setPick] = useState<Pick>('news');
  // A pair first asks which block opens it.
  const [pairing, setPairing] = useState(false);
  const [step, setStep] = useState<'type' | 'origin' | 'where'>('type');
  const [origin, setOrigin] = useState<Origin>('manual');
  const rowsCount = content.rows.length;

  // Where the block can go: gaps between rows and empty slots (a new block
  // never swaps with a block already placed).
  const options: { label: string; target: PlaceTarget }[] = pairing
    ? Array.from({ length: rowsCount + 1 }, (_, gap) => ({
        label:
          gap < rowsCount
            ? `Nova dupla acima da linha ${gap + 1}`
            : `Nova dupla abaixo da linha ${rowsCount}`,
        target: { kind: 'gap', index: gap, pair: true } as PlaceTarget,
      }))
    : listDestinations(content, '').filter((option) => {
        const target = option.target;
        if (target.kind === 'block') return false;
        if (target.kind !== 'slot') return true;
        const row = content.rows.find((r) => r.id === target.rowId);
        return !!row && row.blocks[target.side] === null;
      });
  const lastGap = options.findIndex(
    (option) =>
      option.target.kind === 'gap' && option.target.index === rowsCount
  );
  const [where, setWhere] = useState(String(Math.max(0, lastGap)));

  const add = (type: PortalBlockType, target?: PlaceTarget) => {
    const id = editor.addBlock(
      type,
      target,
      hasOrigin(type) ? origin : 'manual'
    );
    onClose();
    if (id) editor.selectScreen(blockScreen(id));
  };

  const choose = () => {
    if (pick === 'pair') {
      setPairing(true);
      setPick('news');
      setWhere(String(rowsCount));
      return;
    }
    if (hasOrigin(pick) && step === 'type') {
      setStep('origin');
      return;
    }
    if (slot) {
      add(pick, { kind: 'slot', rowId: slot.rowId, side: slot.side });
      return;
    }
    setStep('where');
  };

  const confirm = () => {
    if (pick === 'pair') return;
    add(pick, options[Number(where)]?.target);
  };

  const button = (variant: 'primary' | 'ghost') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)}`;

  const cards: Pick[] = pairing || slot ? TYPES : [...TYPES, 'pair'];

  return (
    <Modal isOpen onClose={onClose} title="Adicionar bloco">
      <div className={handles.portalEditorPicker}>
        {step === 'type' ? (
          <>
            <p className={handles.portalEditorPickerLead}>
              {pairing
                ? 'Qual é o primeiro bloco da dupla? O outro lado fica vazio, para você preencher depois.'
                : 'Qualquer tipo pode entrar em qualquer lugar, e pode haver mais de um do mesmo tipo.'}
            </p>
            <div
              className={handles.portalEditorPickerGrid}
              role="radiogroup"
              aria-label="Tipo do bloco"
            >
              {cards.map((value) => (
                <label key={value} className={handles.portalEditorPickerCard}>
                  <input
                    type="radio"
                    name="portal-block-type"
                    className={handles.portalEditorPickerInput}
                    checked={pick === value}
                    onChange={() => setPick(value)}
                  />
                  <span className={handles.portalEditorPickerIcon}>
                    {value === 'pair' ? <RowPairIcon /> : BLOCK_ICONS[value]}
                  </span>
                  <b className={handles.portalEditorPickerName}>
                    {value === 'pair' ? 'Dupla' : PORTAL_BLOCK_DEFS[value].name}
                  </b>
                  <span className={handles.portalEditorPickerText}>
                    {value === 'pair'
                      ? PAIR_TEXT
                      : PORTAL_BLOCK_DEFS[value].description}
                  </span>
                </label>
              ))}
            </div>
          </>
        ) : step === 'origin' && hasOrigin(pick) ? (
          <div
            className={handles.portalEditorPickerGrid}
            role="radiogroup"
            aria-label="Origem dos itens"
          >
            {(['manual', 'auto'] as const).map((value) => (
              <label key={value} className={handles.portalEditorPickerCard}>
                <input
                  type="radio"
                  name="portal-block-origin"
                  className={handles.portalEditorPickerInput}
                  checked={origin === value}
                  onChange={() => setOrigin(value)}
                />
                <span className={handles.portalEditorPickerIcon}>
                  {value === 'auto' ? <RssIcon /> : <PencilIcon />}
                </span>
                <b className={handles.portalEditorPickerName}>
                  {value === 'auto' ? 'Automático' : 'Manual'}
                </b>
                <span className={handles.portalEditorPickerText}>
                  {value === 'auto'
                    ? `Os itens vêm do fórum sozinhos. Nasce como “${AUTO_TITLES[pick]}”, com 10 tópicos${pick === 'quests' ? ' e os atalhos ligados' : ''}.`
                    : 'Você escreve cada item; a home mostra só a sua lista.'}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <SelectField
            id="portal-picker-where"
            label="Onde entra"
            value={where}
            options={options.map((option, index) => ({
              value: String(index),
              label: option.label,
            }))}
            onChange={setWhere}
            hint="Dá para mudar de lugar depois, pela árvore ou por “Mover para…”."
          />
        )}
        <div className={handles.portalEditorPickerActions}>
          <button type="button" className={button('ghost')} onClick={onClose}>
            Cancelar
          </button>
          {step !== 'type' && (
            <button
              type="button"
              className={button('ghost')}
              onClick={() =>
                setStep(
                  step === 'where' && hasOrigin(pick) && !slot
                    ? 'origin'
                    : 'type'
                )
              }
            >
              Voltar
            </button>
          )}
          <button
            type="button"
            className={button('primary')}
            onClick={step === 'where' ? confirm : choose}
          >
            {step === 'where' ||
            (slot && (step === 'origin' || !hasOrigin(pick)))
              ? 'Adicionar'
              : 'Continuar'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default BlockPicker;
