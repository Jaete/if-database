'use client';

import type { IPublicPlayer } from '@/db/players/publicFields';
import { useCssHandles } from '@/hooks/useCssHandles';
import { evolutionBonusOf } from '@/lib/crossEvolution';
import { abilityChips } from '@/lib/raceAbilityChips';
import { ATTRIBUTE_CAP } from '@/lib/levelUp';
import { formatModifier, modifierOf } from '@/lib/stats';
import { divineResistances } from '@/lib/pantheon/divineGrants';
import { useRaceChoice } from '../useRaceChoice';
import Block from '../Block';
import LineagePlate from '../LineagePlate';
import Field from '../Field';
import TagList from '../TagList';
import type { ScreenId } from '../sheetData';
import {
  ATTRIBUTES,
  formatMeters,
  IDENTITY_FIELDS,
  readAttribute,
  SENSE_FIELDS,
  type AttrKey,
} from '../sheetData';
import { useEditing } from '../EditingContext';
import EditableText from '../EditableText';
import EditableTagList from '../EditableTagList';
import { useCrossEvolutions, useEvolutionDraft } from '../useCrossEvolutions';
import DevotionRow from './DevotionRow';
import LocationRow from './LocationRow';
import OriginRow from './OriginRow';
import StatusPanelHandles from './handles';

interface IProps {
  player: IPublicPlayer;
  onOpenScreen: (id: ScreenId) => void;
}

const STAT_PARTS = ['base', 'raceBonus', 'classBonus', 'evolutionBonus'];

const SEX_OPTIONS = [
  { value: 'F', label: 'Feminino' },
  { value: 'M', label: 'Masculino' },
];

const StatusPanel = ({ player, onOpenScreen }: IProps) => {
  const handles = useCssHandles(StatusPanelHandles);
  const { editable, value, list, read, isFieldDirty } = useEditing();
  const { lineage } = useRaceChoice();

  // Em leitura, só as linhas preenchidas. Em edição, todas — senão um campo
  // vazio nunca poderia ser preenchido a partir da ficha. Com a raça ligada ao
  // códice, a linha "Raça" sai: a placa acima é quem a mostra e a edita.
  // "Origem" entra antes de "Reino", e "Sexo" só existe para a staff editar.
  const identity = IDENTITY_FIELDS.flatMap((field) =>
    field.path === 'kingdom'
      ? [{ path: 'originCity', label: 'Origem' }, field]
      : field.path === 'gender'
        ? [{ path: 'sex', label: 'Sexo' }, field]
        : [field]
  ).filter(({ path }) => {
    if (path === 'originCity') return editable || !!player.originCity;
    if (path === 'sex') return editable;
    return (editable || !!value(path)) && !(lineage && path === 'race');
  });

  // The staff's view of the evolution: saved, or what the draft grants.
  const { list: evolutions } = useCrossEvolutions(editable);
  const { saved: savedEvolution, current: evolution } = useEvolutionDraft();
  const evolutionRecord = evolutions.find((e) => e.slug === evolution);
  // The column shows while the sheet has (or is getting, or losing) one.
  const evolutionColumn =
    !!evolution ||
    !!savedEvolution ||
    ATTRIBUTES.some(({ key }) =>
      Number(value(`playerStats.${key}.evolutionBonus`) ?? 0)
    );

  // O que a raça e a evolução sugerem para as colunas "Raça" e "Evolução". Só
  // informa: o texto do tópico pode ser "à escolha", então a ficha nunca
  // preenche o número sozinha.
  const suggested =
    editable && lineage && !lineage.mixed
      ? lineage.abilityScoreIncrease.flatMap((text) => abilityChips(text))
      : [];
  const suggestedFixed = suggested.filter((chip) => chip.kind === 'fixed');
  const extra = evolutionBonusOf(evolutionRecord);
  const summed = (bonus: (abbr: string, key: AttrKey) => number) =>
    ATTRIBUTES.flatMap(({ key, abbr }) => {
      const total = bonus(abbr, key);
      return total ? [`${abbr} ${formatModifier(total)}`] : [];
    });
  const expected = summed(
    (abbr, key) =>
      suggestedFixed.reduce(
        (sum, chip) =>
          chip.label.startsWith(`${abbr} +`)
            ? sum + Number(chip.label.slice(abbr.length + 2))
            : sum,
        0
      ) + (extra[key] ?? 0)
  );
  const filled = summed(
    (_, key) =>
      Number(value(`playerStats.${key}.raceBonus`) ?? 0) +
      Number(value(`playerStats.${key}.evolutionBonus`) ?? 0)
  );
  const mismatch =
    suggestedFixed.length > 0 && expected.join('·') !== filled.join('·');

  const attributes = ATTRIBUTES.map((a) => ({
    ...a,
    data: readAttribute(player, a.key),
  }));
  const hasAttributes = editable || attributes.some((a) => a.data);
  const hasBreakdown = attributes.some((a) => a.data && !a.data.flat);

  const senses = player.senses;
  const senseTags = [
    senses?.darkvision !== undefined &&
      `Visão no escuro ${formatMeters(senses.darkvision)}`,
    senses?.blindsight !== undefined &&
      `Visão às cegas ${formatMeters(senses.blindsight)}`,
    senses?.tremorsense !== undefined &&
      `Sentido sísmico ${formatMeters(senses.tremorsense)}`,
    senses?.truesight !== undefined &&
      `Visão verdadeira ${formatMeters(senses.truesight)}`,
    senses?.passivePerception !== undefined &&
      `Percepção passiva ${senses.passivePerception}`,
  ].filter((t): t is string => !!t);

  return (
    <div className={handles.sheetStatus}>
      <div className={handles.sheetStatusLineage}>
        <LineagePlate onOpenAbilities={() => onOpenScreen('habilidades')} />
      </div>

      <div className={handles.sheetStatusIdent}>
        <Block title="Identidade">
          <dl className={handles.sheetIdentity}>
            <LocationRow />
            {identity.map(({ path, label }) =>
              path === 'originCity' ? (
                <OriginRow key={path} player={player} />
              ) : path === 'deity' ? (
                <DevotionRow key={path} player={player} />
              ) : (
                <div key={path} className={handles.sheetIdentityItem}>
                  <dt className={handles.sheetIdentityTerm}>{label}</dt>
                  <dd className={handles.sheetIdentityValue}>
                    <EditableText
                      path={path}
                      label={label}
                      options={path === 'sex' ? SEX_OPTIONS : undefined}
                    >
                      {value(path)}
                    </EditableText>
                  </dd>
                </div>
              )
            )}
          </dl>
        </Block>
      </div>

      {hasAttributes && (
        <div className={handles.sheetStatusAttrs}>
          <Block title="Atributos">
            <div className={handles.sheetAttrs}>
              {attributes.map(({ key, abbr, label, data }) => {
                // Em edição, o modificador e o total vêm do rascunho a cada
                // tecla, para o número grande acompanhar o que está sendo
                // digitado. O servidor recalcula os dois na gravação, de modo que
                // este cálculo é só apresentação.
                const sum = editable
                  ? Number(value(`playerStats.${key}.base`) ?? 0) +
                    Number(value(`playerStats.${key}.raceBonus`) ?? 0) +
                    Number(value(`playerStats.${key}.classBonus`) ?? 0) +
                    Number(value(`playerStats.${key}.evolutionBonus`) ?? 0)
                  : null;
                // `capped`: the sheet was cut at 20 on creation. Changing a
                // part lifts the cut, as the server does.
                const live =
                  sum !== null &&
                  read(`playerStats.${key}.capped`) &&
                  !STAT_PARTS.some((part) =>
                    isFieldDirty(`playerStats.${key}.${part}`)
                  )
                    ? Math.min(sum, ATTRIBUTE_CAP)
                    : sum;

                return (
                  <div key={key} className={handles.sheetAttr} title={label}>
                    <span className={handles.sheetAttrAbbr}>{abbr}</span>
                    <span className={handles.sheetAttrLabel}>{label}</span>
                    <span className={handles.sheetAttrMod}>
                      {editable
                        ? formatModifier(modifierOf(live ?? 0))
                        : data
                          ? formatModifier(data.modifier)
                          : '—'}
                    </span>
                    <span className={handles.sheetAttrBreakdown}>
                      {editable ? (
                        <>
                          <EditableText
                            path={`playerStats.${key}.base`}
                            label={`${label}: valor`}
                            as="number"
                            placeholder="0"
                          >
                            {value(`playerStats.${key}.base`)}
                          </EditableText>{' '}
                          <EditableText
                            path={`playerStats.${key}.raceBonus`}
                            label={`${label}: bônus de raça`}
                            as="number"
                            placeholder="+0"
                          >
                            {value(`playerStats.${key}.raceBonus`)}
                          </EditableText>{' '}
                          <EditableText
                            path={`playerStats.${key}.classBonus`}
                            label={`${label}: bônus de classe`}
                            as="number"
                            placeholder="+0"
                          >
                            {value(`playerStats.${key}.classBonus`)}
                          </EditableText>{' '}
                          {evolutionColumn && (
                            <>
                              <span className={handles.sheetAttrEvoField}>
                                <EditableText
                                  path={`playerStats.${key}.evolutionBonus`}
                                  label={`${label}: bônus de evolução`}
                                  as="number"
                                  placeholder="+0"
                                >
                                  {value(`playerStats.${key}.evolutionBonus`)}
                                </EditableText>
                              </span>{' '}
                            </>
                          )}
                          <span className={handles.sheetAttrTotal}>
                            = <b>{live}</b>
                          </span>
                        </>
                      ) : data && !data.flat ? (
                        <>
                          {data.base} {formatModifier(data.raceBonus ?? 0)}{' '}
                          {formatModifier(data.classBonus ?? 0)}{' '}
                          {!!data.evolutionBonus && (
                            <>
                              <em className={handles.sheetAttrEvo}>
                                {formatModifier(data.evolutionBonus)}
                              </em>{' '}
                            </>
                          )}
                          <span className={handles.sheetAttrTotal}>
                            = <b>{data.total}</b>
                          </span>
                        </>
                      ) : data ? (
                        <b>{data.total}</b>
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className={handles.sheetLegend}>
              {hasBreakdown &&
                (attributes.some((a) => a.data?.evolutionBonus) ||
                (editable && evolutionColumn) ? (
                  <>
                    Valor + Raça + Classe +{' '}
                    <em className={handles.sheetAttrEvo}>Evolução</em> =
                    Total.{' '}
                  </>
                ) : (
                  'Valor + Raça + Classe = Total. '
                ))}
              O número grande é o modificador.
            </p>
            {editable && lineage && (
              <p className={handles.sheetLegend}>
                {lineage.pointBased
                  ? `Incremento calculado da mistura: ${lineage.abilityScoreIncrease.join(' ') || 'a definir'}`
                  : lineage.mixed
                    ? 'Mestiço: o incremento segue o que o mestre combinar para a mistura. Preencha a coluna Raça à mão.'
                    : `${lineage.subrace ? `${lineage.name} · ${lineage.subrace.name}` : lineage.name} sugere ${
                        suggested.map((chip) => chip.label).join(' · ') || '—'
                      }.`}
                {evolutionRecord &&
                  ` ${evolutionRecord.name} soma ${summed((_, key) => extra[key] ?? 0).join(' · ')}.`}
                {mismatch && (
                  <span className={handles.sheetLegendWarn}>
                    {' '}
                    {evolutionColumn
                      ? 'As colunas Raça e Evolução somam '
                      : 'A coluna Raça soma '}
                    {filled.join(' · ') || 'nada'}. Confira.
                  </span>
                )}
              </p>
            )}
          </Block>
        </div>
      )}

      <div className={handles.sheetStatusSenses}>
        <Block title="Sentidos e Idiomas">
          <div className={handles.sheetPairs}>
            {/* Em leitura os sentidos são tags já formatadas ("Visão no escuro
              18,0 m"); editar exige o número cru, então em edição cada um vira
              uma linha própria. Idiomas e defesas são listas de tamanho
              variável e continuam somente-leitura por enquanto. */}
            {editable ? (
              SENSE_FIELDS.map(({ path, label, meters }) => (
                <Field key={path} label={`${label}${meters ? ' (m)' : ''}`}>
                  <EditableText path={path} label={label} as="number">
                    {value(path)}
                  </EditableText>
                </Field>
              ))
            ) : (
              <Field label="Sentidos">
                <TagList items={senseTags} emptyLabel="Nenhum" />
              </Field>
            )}
            <Field label="Idiomas">
              <EditableTagList
                path="languages"
                label="Idiomas"
                emptyLabel="Nenhum"
              />
            </Field>
          </div>
        </Block>
      </div>

      <div className={handles.sheetStatusDefenses}>
        <Block title="Defesas">
          <div className={handles.sheetPairs}>
            <Field label="Resistências">
              <EditableTagList
                path="defenses.resistances"
                label="Resistências"
                derived={divineResistances(
                  player.divine,
                  list('defenses.resistances')
                ).map((type) => `${type} · Traço Divino`)}
              />
            </Field>
            <Field label="Vulnerabilidades">
              <EditableTagList
                path="defenses.vulnerabilities"
                label="Vulnerabilidades"
              />
            </Field>
            <Field label="Imunidades a dano">
              <EditableTagList
                path="defenses.damageImmunities"
                label="Imunidades a dano"
              />
            </Field>
            <Field label="Imunidades a condição">
              <EditableTagList
                path="defenses.conditionImmunities"
                label="Imunidades a condição"
              />
            </Field>
          </div>
        </Block>
      </div>
    </div>
  );
};

export default StatusPanel;
