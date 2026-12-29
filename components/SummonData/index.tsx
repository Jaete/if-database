'use client';

import { useId } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type {
  ISummonView,
  TSpeedMode,
  TSummonSection,
} from '@/db/summons/summon';
import type { ISenses } from '@/db/creatures/creatures';
import { attrMapping } from '@/db/l10n/attributesMapping';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier, type AttributeKey } from '@/lib/stats';
import { formulaNumber, type IInvokerContext } from '@/lib/summon/formula';
import { formulaReading } from '@/lib/summon/resolve';
import AttributesGrid from '@/components/AttributesGrid';
import Chips from '@/components/Chips';
import DefensesBlock from '@/components/DefensesBlock';
import EntityDescription from '@/components/EntityDescription';
import EntityImage from '@/components/EntityImage';
import EntityTitle from '@/components/EntityTitle';
import FormulaValue from '@/components/FormulaValue';
import InfoRow from '@/components/InfoRow';
import Segmented from '@/components/Segmented';
import SelectField from '@/components/SelectField';
import StatSection from '@/components/StatSection';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import Details from './Details';
import Invocation from './Invocation';
import PowerCard from './PowerCard';
import { useSummonData } from './useSummonData';
import SummonDataHandles from './handles';
import '@/styles/components/summonData.scss';

interface IProps {
  summon: ISummonView;
  /** The summoner of a link: replaces the "Ver números com" choice. */
  invoker?: IInvokerContext;
  initialFormId?: string;
}

const ATTRIBUTES: [AttributeKey, string][] = [
  ['str', 'FOR'],
  ['dex', 'DES'],
  ['con', 'CON'],
  ['int', 'INT'],
  ['wis', 'SAB'],
  ['cha', 'CAR'],
];
const shortOf = Object.fromEntries(ATTRIBUTES);

const SECTIONS: [TSummonSection, string][] = [
  ['command', 'Comando'],
  ['trait', 'Habilidades'],
  ['action', 'Ações'],
  ['bonusAction', 'Ações Bônus'],
  ['reaction', 'Reações'],
];

/** Walking needs no name. */
const SPEED_NAMES: Record<TSpeedMode, string> = {
  walk: '',
  fly: 'voo ',
  swim: 'nado ',
  climb: 'escalar ',
  burrow: 'escavação ',
};

const SENSES: [keyof ISenses, string, string][] = [
  ['passivePerception', 'Percepção passiva:', ''],
  ['darkvision', 'Visão no escuro:', ' m'],
  ['blindsight', 'Visão às cegas:', ' m'],
  ['tremorsense', 'Percepção sísmica:', ' m'],
  ['truesight', 'Visão verdadeira:', ' m'],
];

const SummonData = ({ summon, invoker, initialFormId }: IProps) => {
  const handles = useCssHandles(SummonDataHandles);
  const { canEdit } = useAuth();
  const calcId = useId();
  const { resolved, setFormId, calcFor, setCalcFor, hasInvoker } =
    useSummonData({ summon, invoker, initialFormId });

  if (!resolved) return null;
  const { form, stats, speed, savingThrows, skills, senses } = resolved;
  const { origin, originStatus, forms } = summon;
  const several = forms.length > 1;

  const unregistered = (registered?: boolean) =>
    canEdit && registered === false ? ' (ainda não cadastrado)' : '';

  const identity: [string, React.ReactNode][] = [
    [
      'Classe:',
      origin &&
        `${origin.className}${canEdit && originStatus?.classRegistered === false ? ' (ainda não cadastrada)' : ''}`,
    ],
    [
      'Arquétipo:',
      origin?.archetypeName &&
        `${origin.archetypeName}${unregistered(originStatus?.archetypeRegistered)}`,
    ],
    [
      'Desbloqueio:',
      origin?.unlockLevel &&
        `Nível ${origin.unlockLevel} de ${origin.className}`,
    ],
    ['Família:', summon.family],
    ['Natureza:', summon.nature],
    ['Elemento:', summon.element],
    ['Papel:', summon.role],
    ['Forma:', !several && form.name],
  ];
  const identityRows = identity.filter(([, value]) => !!value);

  const attributes = ATTRIBUTES.flatMap(([key, label]) => {
    const stat = stats[key];
    if (!stat) return [];
    const { score, modifier } = stat;
    return [
      {
        key,
        label,
        value: modifier === undefined ? '—' : formatModifier(modifier),
        sub:
          score.state === 'number' ? (
            score.value
          ) : (
            <FormulaValue result={score} hasInvoker={hasInvoker} />
          ),
      },
    ];
  });

  const modes = Object.entries(speed) as [
    TSpeedMode,
    NonNullable<(typeof speed)['walk']>,
  ][];
  // Plain numbers fit in one line; a formula needs its own.
  const plainSpeed = modes.every(
    ([, r]) => r.state === 'number' && r.text === formulaNumber(r.value)
  );

  const hasCombat =
    !!resolved.hp ||
    !!resolved.ac ||
    modes.length > 0 ||
    !!resolved.size ||
    !!resolved.speedNote;

  const otherSaves = savingThrows.length
    ? ATTRIBUTES.flatMap(([key, label]) => {
        const modifier = stats[key]?.modifier;
        return modifier === undefined ||
          savingThrows.some((s) => s.attribute === key)
          ? []
          : [`${label} ${formatModifier(modifier)}`];
      })
    : [];

  const shownSenses = SENSES.filter(([key]) => !!senses?.[key]);
  const levels = [...(summon.levels ?? [])].sort((a, b) => a.level - b.level);

  return (
    <div className={handles.summonData}>
      <EntityTitle>{summon.name}</EntityTitle>
      {(summon.title || (canEdit && summon.status === 'draft')) && (
        <div className={handles.summonDataByline}>
          {summon.title && (
            <p className={handles.summonDataSubtitle}>{summon.title}</p>
          )}
          {canEdit && summon.status === 'draft' && (
            <span className={handles.summonDataSeal}>Rascunho</span>
          )}
        </div>
      )}

      {several && (
        <div className={handles.summonDataForms}>
          <Segmented
            variant="tabs"
            label="Forma"
            value={form.id}
            onChange={setFormId}
            options={forms.map((f) => ({
              value: f.id,
              label: f.name,
              ...(f.level ? { note: `nível ${f.level}` } : {}),
            }))}
          />
        </div>
      )}

      {form.image ? (
        <EntityImage
          key={form.id}
          src={form.image}
          alt={`${summon.name}, ${form.name}`}
          iconSrc={summon.icon}
        />
      ) : (
        <div className={handles.summonDataNoImage}>
          <SummonPortraitIcon />
          <span>Sem imagem{several ? ' nesta forma' : ''}</span>
        </div>
      )}

      {summon.summary && (
        <EntityDescription>{summon.summary}</EntityDescription>
      )}
      {summon.description && (
        <Details label="Descrição completa">{summon.description}</Details>
      )}
      {form.description && (
        <p className={handles.summonDataFormText}>{form.description}</p>
      )}

      {identityRows.length > 0 && (
        <StatSection title="Identidade e origem">
          {identityRows.map(([label, value]) => (
            <InfoRow key={label} label={label}>
              {value}
            </InfoRow>
          ))}
        </StatSection>
      )}

      {!invoker && (
        <div className={handles.summonDataCalc}>
          <SelectField
            id={calcId}
            label="Ver números com"
            value={calcFor}
            onChange={setCalcFor}
            options={[
              { value: '', label: 'Sem invocador: só as fórmulas' },
              { value: 'example', label: 'Exemplo: nível 3, prof. +2, SAB +3' },
            ]}
          />
        </div>
      )}

      {attributes.length > 0 && (
        <StatSection title="Atributos">
          <AttributesGrid items={attributes} />
        </StatSection>
      )}

      {hasCombat && (
        <StatSection title="Informações de Combate">
          <div className={handles.summonDataRows}>
            {resolved.hp && (
              <InfoRow label="Pontos de Vida máximos:">
                <FormulaValue
                  result={resolved.hp.value}
                  hasInvoker={hasInvoker}
                />
                {resolved.hp.note && (
                  <span className={handles.summonDataNote}>
                    {resolved.hp.note}
                  </span>
                )}
              </InfoRow>
            )}
            {resolved.ac && (
              <InfoRow label="Classe de Armadura:">
                <FormulaValue
                  result={resolved.ac.value}
                  hasInvoker={hasInvoker}
                />
                {resolved.ac.note && (
                  <span className={handles.summonDataNote}>
                    {resolved.ac.note}
                  </span>
                )}
              </InfoRow>
            )}
            {(modes.length > 0 || resolved.speedNote) && (
              <InfoRow label="Deslocamento:">
                {plainSpeed ? (
                  <>
                    {modes
                      .map(
                        ([mode, r]) =>
                          `${SPEED_NAMES[mode]}${formulaReading(r)} m`
                      )
                      .join(', ')}
                    {resolved.speedNote &&
                      (modes.length
                        ? ` (${resolved.speedNote})`
                        : resolved.speedNote)}
                  </>
                ) : (
                  <>
                    {modes.map(([mode, r]) => (
                      <span key={mode} className={handles.summonDataList}>
                        {SPEED_NAMES[mode]}
                        <FormulaValue
                          result={r}
                          unit="m"
                          hasInvoker={hasInvoker}
                        />
                      </span>
                    ))}
                    {resolved.speedNote && (
                      <span className={handles.summonDataNote}>
                        {resolved.speedNote}
                      </span>
                    )}
                  </>
                )}
              </InfoRow>
            )}
            {resolved.size && (
              <InfoRow label="Tamanho:">
                {resolved.size}
                {resolved.area && `, ${resolved.area}`}
              </InfoRow>
            )}
          </div>
        </StatSection>
      )}

      {savingThrows.length > 0 && (
        <StatSection title="Salvaguardas">
          <div className={handles.summonDataRows}>
            <InfoRow label="Com proficiência:">
              {savingThrows.map(({ attribute, value }) => (
                <span key={attribute} className={handles.summonDataList}>
                  <abbr title={attrMapping[attribute]}>
                    {shortOf[attribute]}
                  </abbr>
                  <FormulaValue result={value} signed hasInvoker={hasInvoker} />
                </span>
              ))}
            </InfoRow>
            {otherSaves.length > 0 && (
              <InfoRow label="Sem proficiência:">
                {otherSaves.join(', ')}
              </InfoRow>
            )}
          </div>
        </StatSection>
      )}

      {skills.length > 0 && (
        <StatSection title="Perícias">
          <div className={handles.summonDataRows}>
            {skills.map(({ name, value }) => (
              <InfoRow key={name} label={`${name}:`}>
                <FormulaValue result={value} signed hasInvoker={hasInvoker} />
              </InfoRow>
            ))}
          </div>
        </StatSection>
      )}

      {resolved.summoning && (
        <Invocation summoning={resolved.summoning} hasInvoker={hasInvoker} />
      )}

      {SECTIONS.map(([section, title]) => {
        const powers = resolved.powers.filter(
          (p) => p.power.section === section
        );
        return (
          powers.length > 0 && (
            <StatSection key={section} title={title}>
              <div className={handles.summonDataList}>
                {powers.map((p) => (
                  <PowerCard
                    key={p.power.id}
                    resolved={p}
                    hasInvoker={hasInvoker}
                  />
                ))}
              </div>
            </StatSection>
          )
        );
      })}

      {resolved.defenses && <DefensesBlock defenses={resolved.defenses} />}

      {shownSenses.length > 0 && (
        <StatSection title="Sentidos">
          {shownSenses.map(([key, label, unit]) => (
            <InfoRow key={key} label={label}>
              {senses?.[key]}
              {unit}
            </InfoRow>
          ))}
        </StatSection>
      )}

      {resolved.languages.length > 0 && (
        <StatSection title="Idiomas">
          <InfoRow label="">{resolved.languages.join(', ')}</InfoRow>
        </StatSection>
      )}

      {levels.length > 0 && (
        <StatSection title="Progressão">
          <ol className={handles.summonDataMarks}>
            {levels.map((mark) => (
              <li
                key={mark.level}
                className={`${handles.summonDataMark}${mark.pending ? ` ${applyModifiers(handles.summonDataMark, 'open')}` : ''}`}
              >
                <span>Nível {mark.level}</span>
                <b>
                  {mark.title ||
                    mark.acquiredPerks?.map((perk) => perk.name).join(', ')}
                </b>
                <Chips
                  items={
                    mark.pending
                      ? []
                      : [mark.level === form.level ? 'Em exibição' : 'Definida']
                  }
                  emptyLabel="A definir"
                />
              </li>
            ))}
          </ol>
        </StatSection>
      )}
    </div>
  );
};

export default SummonData;
