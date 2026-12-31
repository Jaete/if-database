'use client';

import { useState } from 'react';
import { stripMarks } from '@/lib/gameText/plain';
import { useCssHandles } from '@/hooks/useCssHandles';
import { EyeIcon, PencilIcon } from '../../Icons';
import Modal from '@/components/Modal';
import GameText from '../../GameText';
import DetailCard from '../DetailCard';
import { useSideReader } from '../useSideReader';
import PromptModal from '@/components/PromptModal';
import { useEditing } from '../EditingContext';
import { useCatalogRequest } from '../CatalogLayerContext';
import { useRaceChoice } from '../useRaceChoice';
import { usePendingPicks } from '../usePendingPicks';
import PendingFeaturePick from '../PendingFeaturePick';
import HeritageTag from '../../HeritageTag';
import HeritageWait from '../HeritageWait';
import { useHeritage } from '../HeritageContext';
import { useLevelUp } from '../LevelUpContext';
import { heritageState } from './heritageState';
import type { IPendingFeaturePick } from '@/lib/pendingPicks';
import AbilitiesPanelHandles from './handles';

interface IAbility {
  name?: string;
  description?: string;
  /**
   * `'class'` marca o que a classe ligada concede, `'archetype'` o que vem do
   * arquétipo escolhido e `'evolution'` o da evolução racial. Vem resolvido da leitura da ficha, não do documento:
   * aqui é só o que torna a entrada não-editável.
   */
  source?: 'class' | 'archetype' | 'race' | 'evolution';
  /** Nível da classe em que foi concedida. Só nas de `source`. */
  level?: number;
  /** Só na racial: de onde veio, a regra do Mestiço e o rótulo da etiqueta. */
  origin?: string;
  via?: 'hybridHeritage' | 'dominantBlood';
  originTag?: string;
  option?: string;
  staffGranted?: boolean;
  noEffect?: boolean;
  pendingAnatomy?: boolean;
}

interface IEntry extends IAbility {
  name: string;
  group: string;
  /** Caminho do array de origem e posição nele, para saber o que regravar. */
  path: string;
  at: number;
}

/**
 * As seis listas que a tela exibe, na ordem, com o rótulo do grupo.
 *
 * `abilities` e `traits` dividem o mesmo rótulo porque sempre foram exibidos
 * juntos; só a gravação precisa distinguir os dois, e é para isso que cada
 * entrada carrega o próprio `path`.
 */
const SOURCES: readonly { path: string; group: string }[] = [
  { path: 'abilities', group: 'Características' },
  { path: 'traits', group: 'Características' },
  { path: 'actions', group: 'Ações' },
  { path: 'bonusActions', group: 'Ações bônus' },
  { path: 'reactions', group: 'Reações' },
  { path: 'legendaryActions', group: 'Ações lendárias' },
];

/** Para onde vai uma entrada nova de cada grupo. */
const ADD_PATH: Record<string, string> = {
  Características: 'abilities',
  Ações: 'actions',
  'Ações bônus': 'bonusActions',
  Reações: 'reactions',
  'Ações lendárias': 'legendaryActions',
};

const GROUPS = [...new Set(SOURCES.map((s) => s.group))];
const RACE_GROUP = 'Raça';

type Editing = { path: string; at: number; entry: IAbility } | null;

interface IProps {
  /** Class 2.0: `KitAbilities` shows the class ones above this list. */
  withoutClass?: boolean;
}

// Fora isso, tudo o que a tela mostra vem do contexto de edição, que já
// sobrepõe o rascunho aos dados do jogador.
const AbilitiesPanel = ({ withoutClass }: IProps) => {
  const handles = useCssHandles(AbilitiesPanelHandles);
  const reader = useSideReader<IEntry>();
  const [editing, setEditing] = useState<Editing>(null);
  const [choosing, setChoosing] = useState<IPendingFeaturePick | null>(null);
  const picks = usePendingPicks();
  const { editable, objects, setField, value, read } = useEditing();
  const pendingFeatures =
    read<IPendingFeaturePick[]>('pendingFeaturePicks') ?? [];
  const catalog = useCatalogRequest();
  const { lineage, abilities: raceAbilities, freeText } = useRaceChoice();
  const { heritage } = useHeritage();
  const { access } = useLevelUp();
  const pointBased = !!lineage?.pointBased;
  const className = String(value('class') ?? '').trim();
  const keyOf = (entry: IEntry) => `${entry.path}:${entry.at}`;

  // Lido pelo contexto, e não direto do jogador, para a lista refletir o
  // rascunho enquanto não se salva.
  const listOf = (path: string) => objects<IAbility>(path);

  // O que vem do arquétipo sai das listas comuns: tem grupo próprio, onde é
  // escolhido e removido. Deixá-lo aqui o mostraria duas vezes. O mesmo vale
  // para a raça, que tem o grupo dela no topo (ver `raceEntries`).
  const listed: IEntry[] = SOURCES.flatMap(({ path, group }) =>
    listOf(path)
      .map((a, at): IEntry => ({ ...a, name: a?.name ?? '', group, path, at }))
      .filter((a) => a.name && a.source !== 'archetype' && a.source !== 'race')
      .filter((a) => !(withoutClass && a.source === 'class'))
  );
  // The evolution's traits have a group of their own and are never edited here.
  const entries = listed.filter((a) => a.source !== 'evolution');
  const evolutionEntries = listed.filter((a) => a.source === 'evolution');
  const evolutionName = read<string>('evolution.name') ?? 'Evolução';

  // As habilidades raciais vêm da raça escolhida (o rascunho, em edição) e não
  // se editam aqui: trocar a raça é que as troca.
  const raceEntries: IEntry[] = raceAbilities
    .filter((a) => a?.name)
    .map(
      (a, at): IEntry => ({
        ...(a as IAbility),
        name: a.name ?? '',
        group: RACE_GROUP,
        path: 'race',
        at,
      })
    );
  const everyEntry = [...raceEntries, ...evolutionEntries, ...entries];

  /** Owner and staff only: `heritage` is null for everyone else. */
  const stateOf = (entry: IEntry) =>
    heritageState(entry, raceEntries.length, heritage);

  // Em edição todos os grupos aparecem, mesmo vazios: sem a faixa do grupo não
  // haveria onde clicar para criar a primeira entrada dele.
  const groups = GROUPS.map((group) => ({
    group,
    entries: entries.filter((e) => e.group === group),
  })).filter((g) => editable || g.entries.length > 0);

  const shown =
    everyEntry.find((entry) => keyOf(entry) === reader.selectedKey) ??
    everyEntry[0];

  const write = (path: string, at: number, entry: IAbility | null) => {
    const list = listOf(path);
    setField(
      path,
      entry === null
        ? list.filter((_, i) => i !== at)
        : at < 0
          ? [...list, entry]
          : list.map((item, i) => (i === at ? { ...item, ...entry } : item))
    );
  };

  const pendingShown = picks.canAnswer ? pendingFeatures : [];
  if (everyEntry.length === 0 && !editable && pendingShown.length === 0) {
    // With the class list above, an empty rest says nothing.
    if (withoutClass) return null;
    return <p className={handles.sheetEmpty}>Nenhuma habilidade registrada.</p>;
  }

  const viaOf = (entry: IEntry) =>
    entry.staffGranted
      ? 'Concedida pela staff'
      : entry.via === 'dominantBlood'
        ? 'Sangue Forte'
        : 'Herança Híbrida';

  const isMixedTrait = (entry: IEntry) => pointBased && entry.source === 'race';

  /** De onde a entrada vem, na voz da ficha: a classe ligada ou o grupo. */
  const kickerOf = (entry: IEntry) =>
    isMixedTrait(entry)
      ? viaOf(entry)
      : entry.source === 'evolution'
        ? `Evolução · ${evolutionName}`
        : entry.source === 'class'
          ? `${className || 'Classe'}${entry.level ? ` · nível ${entry.level}` : ''}`
          : entry.source === 'race'
            ? entry.via === 'dominantBlood'
              ? `Sangue Forte · ${entry.origin}`
              : entry.via === 'hybridHeritage'
                ? `Herança Híbrida · ${entry.origin}`
                : (entry.origin ?? 'Raça')
            : entry.group;

  const metaOf = (entry: IEntry) => {
    if (!isMixedTrait(entry)) return undefined;
    const { cost } = stateOf(entry);
    return [
      { label: 'Origem', value: entry.origin ?? 'Raça' },
      ...(entry.option ? [{ label: 'Opção', value: entry.option }] : []),
      // The matrix cost reaches the staff only.
      ...(access.isStaff && entry.staffGranted
        ? [{ label: 'Custo', value: 'Nenhum' }]
        : access.isStaff && cost !== undefined
          ? [{ label: 'Custo', value: cost }]
          : []),
    ];
  };

  /** Staff editing: straight to where the grant is decided. */
  const toGrants = (label: string) =>
    editable &&
    access.isStaff && (
      <button
        type="button"
        className={handles.sheetAbilityWhyAction}
        onClick={() => {
          reader.setReading(null);
          catalog.open({ kind: 'race', focus: 'mixed', part: 'concessoes' });
        }}
      >
        {label}
      </button>
    );

  const noteOf = (entry: IEntry) => {
    if (!isMixedTrait(entry)) return undefined;
    const { inert, pending, reason } = stateOf(entry);
    if (inert) {
      return (
        <p
          className={`${handles.sheetAbilityWhy} ${handles.sheetAbilityWhy}--warning`}
        >
          <b>Sem efeito.</b>{' '}
          {reason ?? 'O requisito desta habilidade não está nesta ficha.'}
        </p>
      );
    }
    if (pending) {
      return (
        <p
          className={`${handles.sheetAbilityWhy} ${handles.sheetAbilityWhy}--review`}
        >
          <b>Aguarda a staff.</b> Pede um corpo que o Sangue Forte não tem.
          {toGrants('Avaliar em Concessões')}
        </p>
      );
    }
    if (entry.staffGranted) {
      return (
        <p className={handles.sheetAbilityWhy}>
          <b>Concedida pela staff.</b> Não gasta pontos de herança e vale mesmo
          fora das origens.
          {toGrants('Ver concessões')}
        </p>
      );
    }
    return undefined;
  };

  const modals = (
    <>
      {choosing && (
        <PendingFeaturePick
          item={choosing}
          staff={picks.viaDraft}
          onChoose={(v) => picks.chooseFeature(choosing, v)}
          onClose={() => setChoosing(null)}
        />
      )}
      <Modal
        isOpen={reader.reading !== null}
        onClose={() => reader.setReading(null)}
        title={reader.reading?.name}
      >
        {reader.reading && (
          <div className={handles.sheetReader}>
            <span className={handles.sheetReaderKicker}>
              {kickerOf(reader.reading)}
            </span>
            {noteOf(reader.reading)}
            <div className={handles.sheetReaderText}>
              {reader.reading.description?.trim() ? (
                <GameText text={reader.reading.description} />
              ) : (
                'Sem descrição.'
              )}
            </div>
          </div>
        )}
      </Modal>

      <PromptModal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={
          editing && editing.at >= 0 ? 'Editar habilidade' : 'Nova habilidade'
        }
        confirmLabel={editing && editing.at >= 0 ? 'Salvar' : 'Adicionar'}
        onDelete={
          editing && editing.at >= 0
            ? () => write(editing.path, editing.at, null)
            : undefined
        }
        fields={[
          {
            name: 'name',
            label: 'Nome da habilidade',
            initialValue: editing?.entry.name ?? '',
            placeholder: 'ex.: Traço: Olhar Além do Agora',
          },
          {
            name: 'description',
            label: 'Descrição',
            type: 'multiline',
            required: false,
            initialValue: editing?.entry.description ?? '',
            placeholder: 'O que a habilidade faz, e quando.',
          },
        ]}
        onSubmit={(values) => {
          if (!editing) return;
          write(editing.path, editing.at, {
            name: values.name,
            description: values.description || undefined,
          });
        }}
      />
    </>
  );

  const renderRow = (entry: IEntry) => {
    const key = keyOf(entry);
    const mixedTrait = isMixedTrait(entry);
    const { inert, pending } = stateOf(entry);
    return (
      <div
        key={key}
        className={handles.sheetMasterRow}
        data-current={key === (shown && keyOf(shown)) || undefined}
        // Staff reading someone else's sheet sees what is not in effect.
        data-dim={(mixedTrait && (inert || pending)) || undefined}
        onClick={() => reader.preview(key)}
        onMouseEnter={() => reader.preview(key)}
        onFocus={() => reader.preview(key)}
      >
        <span className={handles.sheetMasterName}>
          <span>
            {entry.name}
            {/* A origem aparece na própria lista: sem isso, a
                            única diferença visível entre o que a classe
                            concede e o que foi digitado seria a ausência do
                            lápis, e só em modo edição. */}
            {mixedTrait && (
              <span className={handles.sheetMasterTags}>
                <HeritageTag
                  tone={entry.via === 'dominantBlood' ? 'accent' : 'neutral'}
                >
                  {viaOf(entry)}
                </HeritageTag>
                {inert ? (
                  <HeritageTag tone="warning">Sem efeito</HeritageTag>
                ) : (
                  pending && (
                    <HeritageTag tone="review">Aguarda a staff</HeritageTag>
                  )
                )}
              </span>
            )}
            {!mixedTrait &&
              (entry.source === 'class' ||
                entry.source === 'race' ||
                entry.source === 'evolution') && (
                <span className={handles.sheetMasterOrigin}>
                  {entry.source === 'race'
                    ? (entry.originTag ?? 'raça')
                    : entry.source === 'evolution'
                      ? 'evolução'
                      : 'classe'}
                </span>
              )}
          </span>
          {entry.description && (
            <span className={handles.sheetMasterSummary}>
              {stripMarks(entry.description)}
            </span>
          )}
        </span>
        {/* O botão de ler é quem carrega o `data-opt`: é a ação da
                        linha, e é por ele que as setas do teclado andam pela
                        lista. */}
        <button
          type="button"
          className={handles.sheetMasterRead}
          data-opt
          onClick={() => reader.open(key, entry)}
          aria-label={`Ler ${entry.name}`}
        >
          <EyeIcon />
        </button>
        {editable &&
          entry.source !== 'class' &&
          entry.source !== 'race' &&
          entry.source !== 'evolution' && (
            <button
              type="button"
              className={handles.sheetMasterEdit}
              onClick={() =>
                setEditing({ path: entry.path, at: entry.at, entry })
              }
              aria-label={`Editar ${entry.name}`}
            >
              <PencilIcon />
            </button>
          )}
      </div>
    );
  };

  const raceGroup = lineage ? (
    <div className={handles.sheetMasterGroup} role="group" aria-label="Raça">
      <span className={handles.sheetCaption}>
        {`Raça · ${lineage.label} `}
        <a
          className={handles.sheetMasterGroupLink}
          href={`/embed/races/${lineage.slug}`}
          target="_blank"
          rel="noreferrer"
        >
          página ›
        </a>
      </span>
      {pointBased && <HeritageWait />}
      {raceEntries.map(renderRow)}
      {raceEntries.length === 0 && (
        <p className={handles.sheetEmpty}>
          Nenhuma habilidade ainda: a escolha da raça está incompleta.
        </p>
      )}
      {editable && (
        <div className={handles.sheetMasterNote}>
          <span>Estas vêm da raça e não se editam aqui.</span>
          {lineage.mixed && (
            <button
              type="button"
              onClick={() => catalog.open({ kind: 'race', focus: 'mixed' })}
            >
              Revisar mestiçagem
            </button>
          )}
          <button type="button" onClick={() => catalog.open({ kind: 'race' })}>
            Trocar raça
          </button>
        </div>
      )}
    </div>
  ) : editable ? (
    <div className={handles.sheetMasterGroup} role="group" aria-label="Raça">
      <span className={handles.sheetCaption}>Raça</span>
      <div className={handles.sheetMasterNote}>
        <span>
          {freeText
            ? `A raça está em texto livre (${freeText}). Vincule-a ao códice para as habilidades raciais entrarem aqui.`
            : 'Vincule a raça ao códice para as habilidades raciais entrarem aqui.'}
        </span>
        <button type="button" onClick={() => catalog.open({ kind: 'race' })}>
          Vincular raça
        </button>
      </div>
    </div>
  ) : null;

  const evolutionSlug = read<string>('evolution.slug');
  const evolutionGroup = evolutionEntries.length > 0 && (
    <div
      className={handles.sheetMasterGroup}
      role="group"
      aria-label="Evolução"
    >
      <span className={handles.sheetCaption}>
        {`Evolução · ${evolutionName} `}
        {lineage && evolutionSlug && (
          <a
            className={handles.sheetMasterGroupLink}
            href={`/embed/races/${lineage.slug}?evo=${evolutionSlug}#evolucoes`}
            target="_blank"
            rel="noreferrer"
          >
            página ›
          </a>
        )}
      </span>
      {evolutionEntries.map(renderRow)}
    </div>
  );

  // Características com escolha já ganhas e nunca respondidas: o dono responde
  // aqui (grava na hora) e a staff em edição, pelo rascunho.
  const pendingGroup = pendingShown.length > 0 && (
    <div
      className={handles.sheetMasterGroup}
      role="group"
      aria-label="Escolhas pendentes"
    >
      <span className={handles.sheetCaption}>Escolhas pendentes</span>
      {pendingShown.map((item) => {
        const draft = picks.draftFeatureValue(item.feature, item.level);
        return (
          <div
            key={`${item.feature}@${item.level}`}
            className={handles.sheetMasterRow}
          >
            <span className={handles.sheetMasterName}>
              <span>{`${item.name} · ${item.label}`}</span>
              <span className={handles.sheetMasterSummary}>
                {draft
                  ? `Escolhido (não salvo): ${draft}`
                  : `Nível ${item.level} · falta escolher`}
              </span>
            </span>
            <button
              type="button"
              className={handles.sheetTalentNodeBtn}
              onClick={() => setChoosing(item)}
            >
              {draft ? 'Trocar escolha' : 'Escolher'}
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <div className={handles.sheetMasterLayout}>
        <div className={handles.sheetMasterList} data-listnav>
          {pendingGroup}
          {raceGroup}
          {evolutionGroup}
          {groups.map(({ group, entries: list }) => (
            <div
              key={group}
              className={handles.sheetMasterGroup}
              role="group"
              aria-label={group}
            >
              <span className={handles.sheetCaption}>{group}</span>
              {list.map(renderRow)}
              {editable && (
                <button
                  type="button"
                  className={handles.sheetMasterAdd}
                  onClick={() =>
                    setEditing({ path: ADD_PATH[group], at: -1, entry: {} })
                  }
                >
                  + Adicionar
                </button>
              )}
            </div>
          ))}
        </div>
        {shown && (
          <DetailCard
            id={reader.detailId}
            kicker={kickerOf(shown)}
            title={shown.name}
            text={shown.description}
            meta={metaOf(shown)}
            note={noteOf(shown)}
          />
        )}
      </div>
      {modals}
    </>
  );
};

export default AbilitiesPanel;
