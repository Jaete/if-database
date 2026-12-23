'use client';

import type { ReactNode } from 'react';
import type { IRaceTrait, IRaceTraitTable } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  aptPairs,
  descBlocks,
  isSubraceTable,
  toAbilityChips,
} from '@/lib/raceView';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  TrashIcon,
} from '../../Icons';
import RaceBadge from '../../RaceBadge';
import RaceChips from '../../RaceChips';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceIconButton from '../../RaceIconButton';
import RaceTable from '../../RaceTable';
import RaceTableHandles from '../../RaceTable/handles';
import { NUMERALS } from '../fields';
import type { IRaceActions, IRaceView, TraitScope } from '../types';
import CategoryBadge from './CategoryBadge';
import AbilitiesHandles from './handles';

interface IProps {
  traits: IRaceTrait[];
  scope: TraitScope;
  /** Dona da lista quando não é a raça: sub-raça ou `evolucao:<slug>`. */
  subrace?: string;
  actions: IRaceActions;
  /**
   * A raça dona da lista. Com ela, a tabela de aptidões por sub-raça ganha
   * links para cada sub-raça e marca a que está em exibição.
   */
  race?: IRaceView;
  currentSub?: string;
  onSelectSub?: (slug: string) => void;
}

const META: readonly [keyof NonNullable<IRaceTrait['meta']>, string][] = [
  ['usage', 'Utilização'],
  ['action', 'Ação'],
  ['range', 'Alcance'],
  ['duration', 'Duração'],
  ['choice', 'Escolha'],
  ['condition', 'Condição'],
];

const NUMERIC = /^[+\-−]?\d+([.,]\d+)?([dD]\d+)?(\s?(MP|PV|m|%))?$/;

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Parágrafos e listas de uma descrição. */
const Prose = ({ text }: { text: string }) => (
  <>
    {descBlocks(text).map((block, i) =>
      block.type === 'p' ? (
        <p key={i}>{block.text}</p>
      ) : (
        <ul key={i}>
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )
    )}
  </>
);

interface ITraitTableProps {
  table: IRaceTraitTable;
  race?: IRaceView;
  currentSub?: string;
  onSelectSub?: (slug: string) => void;
}

/** A tabela de uma habilidade: genérica, ou a de aptidões por sub-raça. */
const TraitTable = ({
  table,
  race,
  currentSub,
  onSelectSub,
}: ITraitTableProps) => {
  const link = useCssHandles(RaceTableHandles);
  const byName = race?.subraces.find(
    (s) => fold(s.name) === fold(table.rows[0]?.[0] ?? '')
  );
  const aptMode = Boolean(race && byName && isSubraceTable(table.head));

  let head = table.head;
  let rows = table.rows;
  let caption: ReactNode;
  if (aptMode && head.length === 3) {
    // "Escolha livre" igual em toda linha vira a legenda única da tabela.
    const free = rows[0][2];
    if (rows.every((r) => r[2] === free)) {
      head = head.slice(0, 2);
      rows = rows.map((r) => r.slice(0, 2));
      caption = (
        <>
          Toda sub-raça recebe os 2 pontos fixos da sua linha e mais{' '}
          <RaceChips chips={[{ label: `${free} livre`, kind: 'free' }]} /> em
          qualquer atributo. Máximo de +2 racial por atributo.
        </>
      );
    }
  }

  const last = rows[rows.length - 1];
  const hasTotal = rows.length > 2 && /^total$/i.test(last[0]);
  const body = hasTotal ? rows.slice(0, -1) : rows;
  const num = head
    .map((_, i) => i)
    .filter((i) => !aptMode && body.every((r) => NUMERIC.test(r[i] ?? '')));

  return (
    <RaceTable
      head={head}
      num={num}
      chipCols={aptMode ? [1] : []}
      widths={aptMode ? ['38%', undefined] : undefined}
      label={aptMode ? `Aptidões por sub-raça de ${race?.name}` : undefined}
      caption={caption}
      foot={hasTotal ? last : undefined}
      rows={body.map((r, k) => {
        const sub = aptMode
          ? race?.subraces.find((s) => fold(s.name) === fold(r[0]))
          : undefined;
        return {
          key: `${k}-${r[0]}`,
          current: Boolean(sub && sub.slug === currentSub),
          cells: r.map((cell, i) => {
            if (aptMode && i === 0 && sub) {
              return (
                <button
                  key={cell}
                  type="button"
                  className={link.raceTableLink}
                  onClick={() => onSelectSub?.(sub.slug)}
                >
                  {cell}
                </button>
              );
            }
            if (aptMode && i === 1) {
              const pairs = aptPairs(cell);
              return pairs ? (
                <RaceChips key={cell} chips={toAbilityChips(pairs)} />
              ) : (
                cell
              );
            }
            return cell;
          }),
        };
      })}
    />
  );
};

/** Uma lista de habilidades raciais, com as opções "Escolha uma". */
const Abilities = ({
  traits,
  scope,
  subrace,
  actions,
  race,
  currentSub,
  onSelectSub,
}: IProps) => {
  const handles = useCssHandles(AbilitiesHandles);
  const { canEdit } = actions;
  const tableProps = { race, currentSub, onSelectSub };

  return (
    <>
      {traits.length > 0 ? (
        <ul className={handles.raceAbl}>
          {traits.map((trait, i) => {
            const meta = trait.meta;
            const cells = META.filter(
              ([key]) =>
                meta?.[key] && !(key === 'action' && meta[key] === meta.type)
            );
            const hasMeta =
              Boolean(meta?.type) ||
              cells.length > 0 ||
              (meta?.extra?.length ?? 0) > 0;
            return (
              <li key={`${i}-${trait.name}`} className={handles.raceAb}>
                <div className={handles.raceAbHead}>
                  <div className={handles.raceAbTitle}>
                    <h3>{trait.name}</h3>
                    <CategoryBadge name={trait.name} subrace={subrace} />
                    {meta?.replaces && (
                      <RaceBadge
                        kind="rep"
                        title={`Esta habilidade toma o lugar de ${meta.replaces}`}
                      >
                        Substitui {meta.replaces}
                      </RaceBadge>
                    )}
                    {meta?.status === 'pending' && (
                      <RaceBadge kind="warn">Regulamentação pendente</RaceBadge>
                    )}
                  </div>
                  {canEdit && (
                    <div className={handles.raceAbTools}>
                      <RaceIconButton
                        small
                        off={i === 0}
                        label={`Subir ${trait.name}`}
                        icon={<ChevronUpIcon />}
                        onClick={() => actions.moveTrait(scope, i, -1)}
                      />
                      <RaceIconButton
                        small
                        off={i === traits.length - 1}
                        label={`Descer ${trait.name}`}
                        icon={<ChevronDownIcon />}
                        onClick={() => actions.moveTrait(scope, i, 1)}
                      />
                      <RaceIconButton
                        small
                        label={`Editar ${trait.name}`}
                        icon={<PencilIcon />}
                        onClick={() => actions.editTrait(scope, i)}
                      />
                      <RaceIconButton
                        small
                        danger
                        label={`Excluir ${trait.name}`}
                        icon={<TrashIcon />}
                        onClick={() => actions.deleteTrait(scope, i)}
                      />
                    </div>
                  )}
                </div>
                {hasMeta && (
                  <dl className={handles.raceAbMeta}>
                    {meta?.type && (
                      <div className={handles.raceAbMetaType}>
                        <dt>Tipo</dt>
                        <dd>{meta.type}</dd>
                      </div>
                    )}
                    {cells.map(([key, label]) => (
                      <div key={key}>
                        <dt>{label}</dt>
                        <dd>{meta?.[key] as string}</dd>
                      </div>
                    ))}
                    {meta?.extra?.map((e) => (
                      <div key={e.label}>
                        <dt>{e.label}</dt>
                        <dd>{e.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className={handles.raceAbBody}>
                  <Prose text={trait.description} />
                  {meta?.status === 'pending' && meta.note && (
                    <p className={handles.raceAbPend}>
                      <b>A definir:</b> {meta.note}
                    </p>
                  )}
                  {trait.table && (
                    <TraitTable table={trait.table} {...tableProps} />
                  )}
                  {trait.options && trait.options.length > 0 && (
                    <div
                      className={handles.raceAbOpts}
                      role="group"
                      aria-label={`Opções de ${trait.name}`}
                    >
                      <span className={handles.raceAbOptsCap}>Escolha uma</span>
                      {trait.options.map((option, k) => (
                        <div
                          key={`${k}-${option.name}`}
                          className={handles.raceAbOpt}
                        >
                          <div>
                            <i>{NUMERALS[k] ?? k + 1}</i>
                            <h4>{option.name}</h4>
                          </div>
                          <Prose text={option.description} />
                          {option.table && <TraitTable table={option.table} />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        canEdit && (
          <p className={handles.raceAbEmpty}>Nenhuma habilidade ainda.</p>
        )
      )}
      {canEdit && (
        <RaceGhostAdd
          label={scope === 'base' ? 'Habilidade só da raça base' : 'Habilidade'}
          onClick={() => actions.addTrait(scope)}
        />
      )}
    </>
  );
};

export default Abilities;
