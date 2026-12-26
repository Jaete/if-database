'use client';

import { useState } from 'react';
import type { IPlayerSpell } from '@/db/citizens/citizen';
import { SPELL_FIELDS } from '@/db/l10n/spells';
import { circleName } from '@/lib/classRules/casting';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../../../LevelUpButton';
import LevelUpViewHandles from '../../LevelUpView/handles';
import KitSpellLayerHandles from '../handles';

interface IProps {
  opensAt: number[];
  referenceCosts?: number[];
  /** Why the rules refuse a circle; empty when open. */
  whyNot: (circle: number) => string;
  onCancel: () => void;
  onAdd: (circle: number, spell: IPlayerSpell, reason: string) => void;
}

/** A spell outside the catalog, written by the staff. */
const Write = ({
  opensAt,
  referenceCosts,
  whyNot,
  onCancel,
  onAdd,
}: IProps) => {
  const handles = useCssHandles(KitSpellLayerHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const referenceOf = (circle: number) => referenceCosts?.[circle];
  const [circle, setCircle] = useState(opensAt.length > 1 ? 1 : 0);
  const [cost, setCost] = useState(String(referenceOf(circle) ?? ''));
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');

  const why = whyNot(circle);
  const name = values.name?.trim() ?? '';
  const ready = !!name && cost !== '' && (!why || !!reason.trim());

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const written = Object.fromEntries(
      Object.entries(values)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => value)
    );
    onAdd(
      circle,
      {
        ...written,
        name,
        mpCost: Math.max(0, Math.floor(Number(cost) || 0)),
        prepared: true,
      },
      reason.trim()
    );
  };

  const input = (key: string, label: string, placeholder: string) => (
    <label key={key} className={handles.kspField}>
      {label}
      <input
        type="text"
        value={values[key] ?? ''}
        placeholder={placeholder}
        onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className={`${lu.luContent} ${lu.luContent}--single`}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Magia fora do catálogo</h3>
          <p>
            Fica só nesta ficha. Quando a magia entrar no catálogo, troque por
            ela.
          </p>
        </div>
        <form className={handles.kspForm} onSubmit={submit}>
          {input('name', 'Nome da magia', 'ex.: Allegro')}
          <label
            className={`${handles.kspField} ${applyModifiers(handles.kspField, 'short')}`}
          >
            Círculo
            <select
              value={circle}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCircle(next);
                setCost(String(referenceOf(next) ?? ''));
              }}
            >
              {opensAt.map((at, i) => (
                <option key={i} value={i}>
                  {circleName(i)}
                  {whyNot(i) ? ` (abre no nível ${at})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label
            className={`${handles.kspField} ${applyModifiers(handles.kspField, 'short')}`}
          >
            Custo em MP
            <input
              type="number"
              min="0"
              inputMode="numeric"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
            {referenceOf(circle) !== undefined && (
              <small className={handles.kspHint}>
                Referência do círculo: {referenceOf(circle)} MP
              </small>
            )}
          </label>
          {SPELL_FIELDS.map((f) => input(f.name, f.label, f.placeholder))}
          <label
            className={`${handles.kspField} ${applyModifiers(handles.kspField, 'wide')}`}
          >
            Descrição
            <textarea
              value={values.description ?? ''}
              placeholder="O que a magia faz."
              onChange={(e) =>
                setValues((v) => ({ ...v, description: e.target.value }))
              }
            />
          </label>
          {why && (
            <label
              className={`${handles.kspField} ${applyModifiers(handles.kspField, 'wide')}`}
            >
              Justificativa da staff
              <input
                type="text"
                maxLength={200}
                value={reason}
                placeholder="Por que usar mesmo assim"
                onChange={(e) => setReason(e.target.value)}
              />
              <small className={handles.kspHint}>{why}</small>
            </label>
          )}
          <div className={handles.kspFoot}>
            <LevelUpButton variant="ghost" onClick={onCancel}>
              Cancelar
            </LevelUpButton>
            <LevelUpButton type="submit" variant="primary" disabled={!ready}>
              Adicionar
            </LevelUpButton>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Write;
