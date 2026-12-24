'use client';

import { useState } from 'react';
import type { IKitLevelPlan, IPlanTalent } from '@/lib/levelUp';
import { ATTRIBUTE_CAP, ATTRIBUTE_KEYS, ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { formatModifier, modifierOf, type AttributeKey } from '@/lib/stats';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { norm } from '@/lib/classView/screen';
import SearchBox from '../../SearchBox';
import LevelUpDetail from '../LevelUpDetail';
import TalentPickList from '../LevelUpView/TalentPickList';
import LevelUpViewHandles from '../LevelUpView/handles';
import KitReasonField, { type IStaffPick } from '../KitReasonField';
import KitFlowHandles from './handles';

export const KitAttributes = ({
  plan,
  points,
  onChange,
}: {
  plan: IKitLevelPlan;
  points: Partial<Record<AttributeKey, number>>;
  onChange: (next: Partial<Record<AttributeKey, number>>) => void;
}) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const total = plan.universal?.attributePoints ?? 0;
  const used = Object.values(points).reduce((a, b) => a + (b ?? 0), 0);

  const move = (key: AttributeKey, delta: number) => {
    const value = (points[key] ?? 0) + delta;
    const next = { ...points, [key]: value };
    if (!value) delete next[key];
    onChange(next);
    sheetSounds.play(delta > 0 ? 'pick' : 'unpick');
  };

  return (
    <div className={`${handles.luContent} ${handles.luContent}--single`}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>Distribua {total} pontos</h3>
          <p>
            Os {total} no mesmo atributo, ou 1 em dois. O teto é {ATTRIBUTE_CAP}
            .
          </p>
        </div>
        <div className={handles.luPool}>
          <span className={handles.luPips}>
            {Array.from({ length: total }, (_, i) => (
              <i key={i} data-on={i < used || undefined} />
            ))}
          </span>
          <span>
            {total - used} {total - used === 1 ? 'ponto' : 'pontos'} para gastar
          </span>
        </div>
        <div className={handles.luAlloc}>
          {ATTRIBUTE_KEYS.map((key) => {
            const [abbr, name] = ATTRIBUTE_LABELS[key];
            const from = plan.attributes[key].total;
            const add = points[key] ?? 0;
            return (
              <div
                key={key}
                className={`${handles.luAllocRow}${add ? ` ${handles.luAllocRow}--up` : ''}`}
              >
                <span data-ab>{abbr}</span>
                <span data-name>{name}</span>
                <span data-step>
                  <button
                    type="button"
                    aria-label={`Tirar ponto de ${name}`}
                    disabled={!add}
                    onClick={() => move(key, -1)}
                  >
                    −
                  </button>
                  <output>{from + add}</output>
                  <button
                    type="button"
                    aria-label={`Pôr ponto em ${name}`}
                    disabled={
                      used >= total || add >= 2 || from + add >= ATTRIBUTE_CAP
                    }
                    onClick={() => move(key, 1)}
                  >
                    +
                  </button>
                </span>
                <span data-value>
                  {formatModifier(modifierOf(from))}
                  {modifierOf(from + add) !== modifierOf(from) && (
                    <>
                      {' → '}
                      <b>{formatModifier(modifierOf(from + add))}</b>
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const KitTalents = ({
  plan,
  value,
  onChange,
  staff,
}: {
  plan: IKitLevelPlan;
  value: string[];
  onChange: (next: string[]) => void;
  staff?: IStaffPick;
}) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const own = useCssHandles(KitFlowHandles);
  const [query, setQuery] = useState('');
  const [hover, setHover] = useState('');
  const options = plan.universal?.talentOptions ?? [];
  const want = plan.universal?.generalTalents ?? 0;
  const q = norm(query);
  const list = options
    .filter((t: IPlanTalent) => !q || norm(t.name).includes(q))
    .sort((a, b) => Number(b.ok) - Number(a.ok));
  const focus = options.find((t) => t.key === (hover || value[0]));

  const select = (key: string) => {
    if (value.includes(key)) {
      onChange(value.filter((k) => k !== key));
    } else {
      onChange(want > 1 ? [...value, key].slice(-want) : [key]);
    }
    sheetSounds.play('pick');
  };

  return (
    <div className={handles.luContent}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>
            {want > 1 ? `Escolha ${want} talentos` : 'Escolha um talento'}
          </h3>
        </div>
        <div className={own.kfTools}>
          <SearchBox
            value={query}
            onChange={setQuery}
            label="Buscar talento"
            placeholder="Nome do talento"
          />
        </div>
        {staff && options.some((t) => !t.ok) && (
          <KitReasonField staff={staff} />
        )}
        <TalentPickList
          overridable={!!staff?.reason.trim()}
          list={list}
          className={plan.className}
          selectedKey={value.find((k) => k === hover) ?? value[0] ?? null}
          label="Talentos"
          onHover={setHover}
          onSelect={select}
        />
      </div>
      <LevelUpDetail
        key={focus?.key}
        kind="Talento"
        title={focus?.name ?? 'Toque em um talento para ler.'}
        body={focus ? focus.description : undefined}
      />
    </div>
  );
};
