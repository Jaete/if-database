'use client';

import { useState } from 'react';
import type { IKitPlanChoice } from '@/lib/levelUp';
import type { IClassViewPower } from '@/lib/classView/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { isIdleChoice, narrowChoice } from '@/lib/kitDraft';
import { leadOf } from '@/lib/classView/screen';
import { withoutPreamble } from '@/lib/classRules/sheetView';
import Dropdown from '../../Dropdown';
import LevelUpChoice from '../LevelUpChoice';
import LevelUpViewHandles from '../LevelUpView/handles';
import { CloseIcon } from '../../Icons';
import KitReasonField, { type IStaffPick } from '../KitReasonField';
import KitFlowHandles from './handles';

interface IProps {
  choices: IKitPlanChoice[];
  values: Record<string, string[]>;
  onChange: (setId: string, next: string[]) => void;
  /** To say which ability asks for each choice. */
  powers: IClassViewPower[];
  /** What a choice between attributes is worth ("CD 15"). */
  describe?: (optionName: string) => string | undefined;
  /** Locked options can then be taken, with a reason. */
  staff?: IStaffPick;
}

/** Lists longer than this become a dropdown per pick. */
const CARDS_UP_TO = 8;

const FreeSet = ({
  choice,
  values,
  onChange,
}: {
  choice: IKitPlanChoice;
  values: string[];
  onChange: (next: string[]) => void;
}) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const [text, setText] = useState('');
  const left = choice.missing - values.length;
  const add = () => {
    const next = text.trim();
    if (!next || left <= 0 || values.includes(next)) return;
    onChange([...values, next]);
    setText('');
  };
  return (
    <>
      <div className={handles.luFreeRow}>
        <label className={handles.luFreeLabel}>
          <span>{choice.name}</span>
          <input
            className={handles.luFreeInput}
            value={text}
            maxLength={60}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
        </label>
        <button
          type="button"
          className={handles.luFreeAdd}
          disabled={left <= 0 || !text.trim()}
          onClick={add}
        >
          Adicionar
        </button>
      </div>
      <div className={handles.luFreeChips}>
        {values.map((v) => (
          <span key={v} className={handles.luFreeChip}>
            {v}
            <button
              type="button"
              aria-label={`Tirar ${v}`}
              onClick={() => onChange(values.filter((x) => x !== v))}
            >
              <CloseIcon />
            </button>
          </span>
        ))}
      </div>
    </>
  );
};

/** The internal choices due: element, school, patron, weapon family. */
const KitChoiceSets = ({
  choices: all,
  values,
  onChange,
  powers,
  describe,
  staff,
}: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const choices = all
    .map((c) => narrowChoice(c, values, !!staff))
    .filter((c) => staff || !isIdleChoice(c));

  if (choices.length === 0) {
    return <p className={handles.kfMuted}>Nenhuma outra escolha aqui.</p>;
  }
  const overridable = !!staff?.reason.trim();
  const anyLock = choices.some(
    (c) => !c.freeText && c.options.some((o) => o.locked)
  );
  const sections = choices.map((choice) => {
    const chosen = values[choice.setId] ?? [];
    const power = powers.find((p) => p.id === choice.powerId);
    const set = (next: string[]) => {
      onChange(choice.setId, next);
      sheetSounds.play('pick');
    };
    const toggle = (optionId: string) => {
      if (chosen.includes(optionId)) {
        return set(chosen.filter((x) => x !== optionId));
      }
      if (choice.missing === 1) return set([optionId]);
      if (chosen.length < choice.missing) set([...chosen, optionId]);
    };
    return (
      <section key={choice.setId} className={handles.kfBlock}>
        <div className={lu.luPaneHead}>
          <h3>
            {choice.name}{' '}
            <span className={lu.luCounter}>
              {chosen.length} de {choice.missing}
            </span>
          </h3>
          {power && <p>{withoutPreamble(leadOf(power))}</p>}
        </div>
        {choice.waiting ? (
          <p className={handles.kfMuted}>Escolha antes: {choice.waiting}.</p>
        ) : choice.freeText ? (
          <FreeSet choice={choice} values={chosen} onChange={set} />
        ) : choice.options.length > CARDS_UP_TO ? (
          Array.from({ length: choice.missing }, (_, i) => (
            <div key={i} className={handles.kfNarrow}>
              <Dropdown
                fit
                label={
                  choice.missing > 1 ? `${choice.name} ${i + 1}` : choice.name
                }
                value={chosen[i] ?? ''}
                searchLabel="Buscar"
                options={[
                  { value: '', label: 'Escolher' },
                  ...choice.options.map((o) => {
                    const has = choice.chosen.includes(o.id);
                    const elsewhere =
                      o.id !== chosen[i] && chosen.includes(o.id);
                    const why = has
                      ? 'Você já tem.'
                      : elsewhere
                        ? 'Já escolhida aqui.'
                        : o.locked
                          ? o.reason
                          : undefined;
                    return {
                      value: o.id,
                      label: o.name,
                      ...(why ? { reason: why } : {}),
                      disabled: has || elsewhere || (!!why && !overridable),
                    };
                  }),
                ]}
                onChange={(next) => {
                  const list = [...chosen];
                  if (next) list[i] = next;
                  else list.splice(i, 1);
                  set(list.filter(Boolean));
                }}
              />
            </div>
          ))
        ) : (
          <div className={lu.luChoices} role="group" aria-label={choice.name}>
            {choice.options.map((o) => {
              const [name, detail] = o.name.split(' / ');
              const has = choice.chosen.includes(o.id);
              const full =
                choice.missing > 1 &&
                chosen.length >= choice.missing &&
                !chosen.includes(o.id);
              const why = has
                ? 'Você já tem.'
                : o.locked
                  ? o.reason
                  : full
                    ? 'Tire uma para trocar.'
                    : undefined;
              // The staff passes a rule's lock, not a repeat or a full quota.
              const passes =
                !has &&
                !full &&
                !!o.locked &&
                (overridable || (!!staff && chosen.includes(o.id)));
              return (
                <LevelUpChoice
                  key={o.id}
                  name={name}
                  description={describe?.(name) ?? detail ?? o.note ?? ' '}
                  selected={chosen.includes(o.id)}
                  locked={!!why && !passes}
                  reason={why}
                  onSelect={() => toggle(o.id)}
                  onHover={() => {}}
                />
              );
            })}
          </div>
        )}
      </section>
    );
  });
  return (
    <>
      {staff && anyLock && <KitReasonField staff={staff} />}
      {sections}
    </>
  );
};

export default KitChoiceSets;
