'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  draftError,
  effectOfDraft,
  newEffectDraft,
  type EffectDraft,
  type IEffectView,
} from '@/lib/itemCatalog';
import {
  ABILITY_LABELS,
  CONDITION_LABELS,
  EFFECT_TYPE_LABELS,
  ELEMENT_LABELS,
  MODIFIER_LABELS,
  effectText,
} from '@/lib/itemFormat';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PlusIcon,
  TrashIcon,
} from '../Icons';
import ItemField from '../ItemField';
import ItemIconButton from '../ItemButton/IconButton';
import RefPicker from './RefPicker';
import ItemFxBuilderHandles from './handles';
import '@/styles/components/itemFxBuilder.scss';

interface IProps {
  effects: EffectDraft[];
  onChange: (next: EffectDraft[]) => void;
  // Catálogo de efeitos com nome; sem ele, "Efeito nomeado" não é oferecido.
  catalog?: IEffectView[];
  // Mostra o erro de cada linha (depois de uma tentativa de salvar).
  showErrors?: boolean;
}

const entries = (map: Record<string, string>) => Object.entries(map);

const Options = ({
  map,
  empty,
}: {
  map: Record<string, string>;
  empty?: string;
}) => (
  <>
    {empty !== undefined && <option value="">{empty}</option>}
    {entries(map).map(([value, text]) => (
      <option key={value} value={value}>
        {text}
      </option>
    ))}
  </>
);

const str = (value: unknown) =>
  value === undefined || value === null ? '' : String(value);

/**
 * O construtor de efeitos: cada linha é um efeito que a ficha entende (dano,
 * condição, cura, modificador, elemento), um efeito do catálogo ou texto
 * livre. A ordem é a de leitura no detalhe.
 */
const ItemFxBuilder = ({ effects, onChange, catalog, showErrors }: IProps) => {
  const handles = useCssHandles(ItemFxBuilderHandles);
  const base = useId();

  const patch = (index: number, change: Record<string, unknown>) =>
    onChange(effects.map((e, i) => (i === index ? { ...e, ...change } : e)));
  const move = (index: number, dir: -1 | 1) => {
    const next = [...effects];
    [next[index], next[index + dir]] = [next[index + dir], next[index]];
    onChange(next);
  };
  const types = (
    Object.keys(EFFECT_TYPE_LABELS) as EffectDraft['type'][]
  ).filter((type) => type !== 'ref' || catalog);

  const fields = (draft: EffectDraft, i: number) => {
    const id = (name: string) => `${base}-${i}-${name}`;
    const input = (
      name: string,
      label: string,
      extra: { placeholder?: string; wide?: boolean } = {}
    ) => (
      <ItemField
        label={label}
        htmlFor={id(name)}
        className={extra.wide ? handles.itemFxWide : undefined}
      >
        <input
          id={id(name)}
          value={str(draft[name])}
          placeholder={extra.placeholder}
          onChange={(e) => patch(i, { [name]: e.target.value })}
        />
      </ItemField>
    );
    const select = (
      name: string,
      label: string,
      map: Record<string, string>,
      empty?: string
    ) => (
      <ItemField label={label} htmlFor={id(name)}>
        <select
          id={id(name)}
          value={str(draft[name])}
          onChange={(e) => patch(i, { [name]: e.target.value })}
        >
          <Options map={map} empty={empty} />
        </select>
      </ItemField>
    );
    const check = (name: string, label: string) => (
      <label className={handles.itemFxCheck}>
        <input
          type="checkbox"
          checked={!!draft[name]}
          onChange={(e) => patch(i, { [name]: e.target.checked })}
        />
        {label}
      </label>
    );

    switch (draft.type) {
      case 'damage':
        return (
          <>
            {input('dice', 'Dados', { placeholder: '1d6' })}
            {select('element', 'Elemento', ELEMENT_LABELS, 'Não elemental')}
            {select(
              'when',
              'Quando',
              { crit: 'Em acerto crítico' },
              'Ao acertar'
            )}
          </>
        );
      case 'condition':
        return (
          <>
            {select('mode', 'Ação', { apply: 'Aplica', cure: 'Remove' })}
            {select('condition', 'Condição', CONDITION_LABELS)}
            {select(
              'save',
              'Teste de resistência',
              ABILITY_LABELS,
              'Sem teste'
            )}
            {draft.save ? input('saveDc', 'CD', { placeholder: '13' }) : null}
            {input('duration', 'Duração', { placeholder: 'ex.: 1 minuto' })}
            {check('touch', 'Ao tocar')}
          </>
        );
      case 'heal':
        return (
          <>
            {select('resource', 'Restaura', {
              hp: 'HP',
              spellSlot: 'Espaço de magia',
            })}
            {input('amount', 'Quanto', {
              placeholder: draft.resource === 'hp' ? '2d5' : '1',
            })}
            {draft.resource === 'spellSlot'
              ? input('slotLevel', 'Círculo', { placeholder: '3' })
              : null}
            {check('alternative', 'É uma alternativa à linha anterior')}
          </>
        );
      case 'modifier':
        return (
          <>
            {select('target', 'Alvo do bônus', MODIFIER_LABELS)}
            {input('value', 'Valor', { placeholder: '+2' })}
            {check('unit', 'Em porcentagem')}
          </>
        );
      case 'element':
        return (
          <>
            {select('element', 'Elemento', ELEMENT_LABELS)}
            {select('mode', 'Aplica no', { attack: 'Ataque', touch: 'Toque' })}
          </>
        );
      case 'ref': {
        const effect = catalog?.find((e) => e.key === draft.effectId);
        return (
          <>
            <ItemField
              label="Efeito do catálogo"
              className={handles.itemFxWide}
            >
              <RefPicker
                label={`Efeito do catálogo, linha ${i + 1}`}
                catalog={catalog ?? []}
                value={str(draft.effectId)}
                onPick={(e) =>
                  patch(i, {
                    effectId: e.key,
                    name: e.name,
                    scope: e.scope,
                    forumKey: e.key,
                  })
                }
              />
            </ItemField>
            {effect && (
              <p className={handles.itemFxNamedText}>{effect.description}</p>
            )}
          </>
        );
      }
      case 'custom':
        return (
          <ItemField
            label="Texto"
            htmlFor={id('text')}
            className={handles.itemFxWide}
          >
            <textarea
              id={id('text')}
              value={str(draft.text)}
              placeholder="Descreva o efeito como a mesa lê"
              onChange={(e) => patch(i, { text: e.target.value })}
            />
          </ItemField>
        );
    }
  };

  const preview = (draft: EffectDraft, i: number) => {
    if (draft.type === 'ref') return str(draft.name);
    return draftError(draft, i) ? '' : effectText(effectOfDraft(draft, i));
  };

  return (
    <div className={handles.itemFx}>
      {effects.map((draft, i) => {
        const error = showErrors ? draftError(draft, i) : null;
        return (
          <div
            key={i}
            className={`${handles.itemFxRow}${
              error ? ` ${applyModifiers(handles.itemFxRow, 'invalid')}` : ''
            }`}
          >
            <div className={handles.itemFxHead}>
              <span className={handles.itemFxType}>
                {EFFECT_TYPE_LABELS[draft.type]}
              </span>
              <span className={handles.itemFxPreview}>{preview(draft, i)}</span>
              <span className={handles.itemFxActs}>
                <ItemIconButton
                  label="Subir efeito"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUpIcon />
                </ItemIconButton>
                <ItemIconButton
                  label="Descer efeito"
                  disabled={i === effects.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDownIcon />
                </ItemIconButton>
                <ItemIconButton
                  danger
                  label="Remover efeito"
                  onClick={() => onChange(effects.filter((_, n) => n !== i))}
                >
                  <TrashIcon />
                </ItemIconButton>
              </span>
            </div>
            <div className={handles.itemFxFields}>{fields(draft, i)}</div>
            {error && (
              <p className={handles.itemFxError} role="alert">
                <AlertIcon />
                {error}
              </p>
            )}
          </div>
        );
      })}
      <div className={handles.itemFxAdd}>
        <span className={handles.itemFxAddLabel}>Adicionar</span>
        {types.map((type) => (
          <button
            key={type}
            type="button"
            className={handles.itemFxChip}
            onClick={() => onChange([...effects, newEffectDraft(type)])}
          >
            <PlusIcon />
            {EFFECT_TYPE_LABELS[type]}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ItemFxBuilder;
