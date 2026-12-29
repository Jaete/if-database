'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/app/context/AuthContext';
import type {
  ISummonView,
  TSpeedMode,
  TSummonSection,
  TUse,
} from '@/db/summons/summon';
import type { ISenses } from '@/db/creatures/creatures';
import { attrMapping } from '@/db/l10n/attributesMapping';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier, type AttributeKey } from '@/lib/stats';
import { formulaNumber, type IInvokerContext } from '@/lib/summon/formula';
import { USE_NAMES } from '@/lib/summon/labels';
import { formulaReading, speciesFor } from '@/lib/summon/resolve';
import { usesOf } from '@/lib/summon/uses';
import AbilityCard from '@/components/AbilityCard';
import AttributesGrid from '@/components/AttributesGrid';
import Chips from '@/components/Chips';
import DefensesBlock from '@/components/DefensesBlock';
import EntityDescription from '@/components/EntityDescription';
import EntityImage from '@/components/EntityImage';
import EntityTitle from '@/components/EntityTitle';
import FormulaValue from '@/components/FormulaValue';
import InlineNotice from '@/components/InlineNotice';
import InfoRow from '@/components/InfoRow';
import Segmented from '@/components/Segmented';
import SelectField from '@/components/SelectField';
import StatSection from '@/components/StatSection';
import BeastPortraitIcon from '@/components/Icons/BeastPortraitIcon';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import Details from './Details';
import Diet from './Diet';
import Evolution from './Evolution';
import FormPicker from './FormPicker';
import Invocation from './Invocation';
import PowerCard from './PowerCard';
import StaffPanel from './StaffPanel';
import Yields from './Yields';
import { useSummonData } from './useSummonData';
import SummonDataHandles from './handles';
import '@/styles/components/summonData.scss';

interface IProps {
  summon: ISummonView;
  /** The summoner of a link: replaces the "Ver números com" choice. */
  invoker?: IInvokerContext;
  initialFormId?: string;
  /** Which use of the species is being read. */
  use?: TUse;
  /** Lets the staff reveal and hide a form from the sheet. */
  onSetHidden?: (formId: string, hidden: boolean) => Promise<void>;
  /** Opens the staff form, to fix a lost reference. */
  onEdit?: () => void;
}

const ENTRIES = {
  trait: 'traits',
  action: 'actions',
  bonusAction: 'bonusActions',
  reaction: 'reactions',
} as const;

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

const SummonData = ({
  summon,
  invoker,
  initialFormId,
  use = 'summon',
  onSetHidden,
  onEdit,
}: IProps) => {
  const handles = useCssHandles(SummonDataHandles);
  const { canEdit } = useAuth();
  const calcId = useId();
  const [view, setView] = useState(use);
  const species = speciesFor(summon, view);
  const { resolved, setFormId, calcFor, setCalcFor, hasInvoker, open } =
    useSummonData({ summon, invoker, initialFormId, use: view });

  if (!resolved) return null;
  const { form, stats, speed, savingThrows, skills, senses } = resolved;
  const { origin, originStatus, forms } = summon;
  const several = forms.length > 1;
  const animal = view === 'animal';
  const other = usesOf(summon).find((u) => u !== view);
  // The line with its branches; a plain list of levels keeps the tabs.
  const tree = animal || forms.some((f) => f.parentId || f.variant || f.stage);
  const index = forms.findIndex((f) => f.id === form.id);
  const stored = forms[index];
  const monster = summon.monsters?.[form.id];
  const lost = canEdit && !!stored?.monster && !monster;
  const owner = animal ? 'responsável' : 'invocador';

  const unregistered = (registered?: boolean) =>
    canEdit && registered === false ? ' (ainda não cadastrado)' : '';

  const identity: [string, React.ReactNode][] = [
    [
      'Classe:',
      !animal &&
        origin &&
        `${origin.className}${canEdit && originStatus?.classRegistered === false ? ' (ainda não cadastrada)' : ''}`,
    ],
    [
      'Arquétipo:',
      !animal &&
        origin?.archetypeName &&
        `${origin.archetypeName}${unregistered(originStatus?.archetypeRegistered)}`,
    ],
    [
      'Desbloqueio:',
      !animal &&
        origin?.unlockLevel &&
        `Nível ${origin.unlockLevel} de ${origin.className}`,
    ],
    ['Família:', summon.family],
    ['Natureza:', summon.nature],
    ['Elemento:', summon.element],
    ['Papel:', species.role],
    ['Habitat:', summon.habitat],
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
  const levels = animal
    ? []
    : [...(summon.levels ?? [])].sort((a, b) => a.level - b.level);
  const ownDrops = (summon.drops ?? []).some(
    (y) => !y.formIds?.length || y.formIds.includes(form.id)
  );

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

      {other && (
        <div className={handles.summonDataUses}>
          <span>
            Você está vendo como <b>{USE_NAMES[view]}</b>. A mesma espécie
            também é {USE_NAMES[other]}.
          </span>
          <button
            type="button"
            className={handles.summonDataLink}
            onClick={() => setView(other)}
          >
            Ver como {USE_NAMES[other]}
          </button>
        </div>
      )}

      {several && tree && (
        <FormPicker
          summon={summon}
          use={view}
          formId={form.id}
          onChange={setFormId}
          staff={canEdit}
        />
      )}
      {several && !tree && (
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

      {canEdit && (
        <StaffPanel
          key={`staff-${form.id}`}
          summon={summon}
          formId={form.id}
          onFormChange={setFormId}
          onSetHidden={onSetHidden}
        />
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
          {animal ? <BeastPortraitIcon /> : <SummonPortraitIcon />}
          <span>Sem imagem{several ? ' nesta forma' : ''}</span>
        </div>
      )}

      {species.summary && (
        <EntityDescription>{species.summary}</EntityDescription>
      )}
      {species.description && (
        <Details label="Descrição completa">{species.description}</Details>
      )}
      {form.description && (
        <p className={handles.summonDataFormText}>{form.description}</p>
      )}

      {several && (animal || forms.some((f) => f.evolution || f.parentId)) && (
        <Evolution
          forms={forms}
          formId={form.id}
          onChange={setFormId}
          staff={canEdit}
        />
      )}

      {identityRows.length > 0 && (
        <StatSection
          title={!animal && origin ? 'Identidade e origem' : 'Identidade'}
        >
          {identityRows.map(([label, value]) => (
            <InfoRow key={label} label={label}>
              {value}
            </InfoRow>
          ))}
        </StatSection>
      )}

      {monster && (
        <StatSection title="No Bestiário">
          <div className={handles.summonDataRef}>
            <span
              className={handles.summonDataRefThumb}
              style={
                monster.image
                  ? { backgroundImage: `url(${JSON.stringify(monster.image)})` }
                  : undefined
              }
              aria-hidden="true"
            />
            <span>
              <b>{monster.name}</b>
              <small>
                {stored.monster?.useSheet
                  ? 'A ficha desta forma acompanha esta criatura.'
                  : 'Criatura de referência. A ficha não usa os números dela.'}
              </small>
            </span>
            <Link className={handles.summonDataLink} href="/monsters">
              Ir ao Bestiário
            </Link>
          </div>
        </StatSection>
      )}
      {lost && (
        <StatSection title="No Bestiário">
          <InlineNotice tone="error">
            Referência não encontrada: a criatura ligada a {form.name} foi
            excluída do Bestiário. A ficha segue com os valores próprios e os
            herdados. Só a staff vê este aviso.
          </InlineNotice>
          {onEdit && (
            <button
              type="button"
              className={handles.summonDataLink}
              onClick={onEdit}
            >
              Escolher outra criatura
            </button>
          )}
        </StatSection>
      )}

      {!invoker && (!animal || open) && (
        <div className={handles.summonDataCalc}>
          <SelectField
            id={calcId}
            label="Ver números com"
            value={calcFor}
            onChange={setCalcFor}
            options={[
              { value: '', label: `Sem ${owner}: só as fórmulas` },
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

      {!animal && resolved.summoning && (
        <Invocation summoning={resolved.summoning} hasInvoker={hasInvoker} />
      )}

      {SECTIONS.map(([section, title]) => {
        const powers = resolved.powers.filter(
          (p) => p.power.section === section
        );
        const entries =
          section === 'command' ? [] : (form.sheet[ENTRIES[section]] ?? []);
        return (
          powers.length + entries.length > 0 && (
            <StatSection key={section} title={title}>
              <div className={handles.summonDataList}>
                {entries.map((entry, i) => (
                  <AbilityCard key={i} name={entry.name}>
                    {entry.description}
                  </AbilityCard>
                ))}
                {powers.map((p) => (
                  <PowerCard
                    key={p.power.id}
                    resolved={p}
                    hasInvoker={hasInvoker}
                    owner={owner}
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

      {animal && (
        <>
          {summon.diet && <Diet diet={summon.diet} />}
          <Yields
            title="Produção em vida"
            lead="Recolhe-se com o animal vivo, sem matá-lo."
            here={form.products ?? []}
            all={summon.products ?? []}
            formId={form.id}
            forms={forms}
          />
          <Yields
            title="Drops após a morte"
            lead="Só depois que o animal morre."
            here={form.drops ?? []}
            all={summon.drops ?? []}
            formId={form.id}
            forms={forms}
            source={
              canEdit && !ownDrops && form.drops && monster
                ? `Vêm de ${monster.name}, no Bestiário. Cadastre drops próprios para trocar.`
                : undefined
            }
          />
        </>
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
