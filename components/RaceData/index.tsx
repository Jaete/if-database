'use client';

import { useState } from 'react';
import { useOptionalAuth } from '@/app/context/AuthContext';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { isSubraceTable } from '@/lib/raceView';
import type { IRaceChoice } from '@/lib/catalogChoice';
import type { TTraitCategoriesResult } from '@/lib/hybrid/categories';
import type { IRaceCrossEvolution } from '@/lib/raceCrossEvolutions';
import { PencilIcon } from '../Icons';
import ConfirmModal from '../ConfirmModal';
import RaceArt from '../RaceArt';
import RaceGhostAdd from '../RaceGhostAdd';
import RaceIconButton from '../RaceIconButton';
import Abilities from './Abilities';
import Board from './Board';
import CategoryLegend from './CategoryLegend';
import { TraitCategoryContext } from './categoryContext';
import AdminStrip from './AdminStrip';
import ChoiceRules from './ChoiceRules';
import ChoiceStrip from './ChoiceStrip';
import EditorHost from './EditorHost';
import Evolutions from './Evolutions';
import Hero from './Hero';
import Lineage from './Lineage';
import LineageTable from './LineageTable';
import Lore from './Lore';
import Prose from './Prose';
import Sheet from './Sheet';
import TopBar from './TopBar';
import type { IRaceView } from './types';
import { useRaceData } from './useRaceData';
import { useRaceEditor } from './useRaceEditor';
import { useTraitCategories } from './useTraitCategories';
import RaceDataHandles from './handles';
import '@/styles/components/raceData.scss';

interface IProps {
  race: IRaceView;
  /** Sub-raça aberta ao entrar (`?sub=`). */
  initialSub?: string;
  /** Esconde toda a edição, mesmo para quem pode editar. */
  readOnly?: boolean;
  /**
   * Prévia dentro de outra página (importação de documento): só leitura, sem
   * barra do topo nem faixa admin, e sem mexer na URL.
   */
  preview?: boolean;
  /** Rota da listagem: `/races` no site, `/embed/races` no iframe do fórum. */
  basePath?: string;
  /**
   * Seletor da ficha: sem edição nem navegação, com a faixa de escolha no topo
   * e, no Mestiço, o seletor de cada regra de escolha.
   */
  choice?: IRaceChoice;
  /** Selo por habilidade; o servidor só manda para a staff. */
  categories?: TTraitCategoriesResult;
  /** Evoluções que qualquer raça recebe; só as páginas de raça passam. */
  crossEvolutions?: IRaceCrossEvolution[];
  /** Transversal aberta ao entrar (`?evo=`). */
  initialCross?: string;
}

/**
 * O detalhe de uma raça: topo, ficha de traços, habilidades, crônica e
 * sub-raças. Quem pode editar corrige cada seção no lápis dela.
 */
const RaceData = ({
  race: initial,
  initialSub,
  readOnly = false,
  preview = false,
  basePath = '/races',
  choice,
  categories,
  crossEvolutions,
  initialCross,
}: IProps) => {
  const handles = useCssHandles(RaceDataHandles);
  const auth = useOptionalAuth();
  const canEdit = !readOnly && !preview && !choice && (auth?.canEdit ?? false);
  const data = useRaceData(initial, initialSub, preview);
  const { race, sub } = data;

  const { editing, close, removing, setRemoving, actions } = useRaceEditor(
    data,
    canEdit
  );
  const [imageIndex, setImageIndex] = useState(0);
  const category = useTraitCategories(race.slug, categories);

  const mixed = (race.choiceRules?.length ?? 0) > 0;
  const hasSubs = race.subraces.length > 0;
  const abilityCount = race.traits.length + (race.baseOnlyTraits?.length ?? 0);
  const current = race.images[Math.min(imageIndex, race.images.length - 1)];

  const managed = Boolean(race.managed);
  const hasBoard = managed && race.subraces.some((s) => s.availability);
  const hasLineages = managed && (race.lineages?.length ?? 0) > 0;
  // A race or sub-race of the other sex only cannot receive it.
  const cross = (crossEvolutions ?? []).filter(
    (e) =>
      !e.sex ||
      [race.availability?.sex, sub?.availability?.sex].every(
        (only) => !only || only === e.sex
      )
  );
  const hasEvolutions =
    (managed && ((race.evolutions?.length ?? 0) > 0 || canEdit)) ||
    cross.length > 0;
  const hasAptTable = race.traits.some(
    (t) => t.table && isSubraceTable(t.table.head)
  );

  const sections = managed
    ? [
        ...(race.history
          ? [{ id: 'apresentacao', label: 'Apresentação' }]
          : []),
        { id: 'habilidades', label: 'Características' },
        ...(hasBoard ? [{ id: 'quadro', label: 'Quadro' }] : []),
        ...(hasLineages ? [{ id: 'linhagens', label: 'Linhagens' }] : []),
        ...(race.physical ? [{ id: 'anatomia', label: 'Anatomia' }] : []),
        ...(race.behavior ? [{ id: 'cultura', label: 'Cultura' }] : []),
        ...(hasSubs || canEdit
          ? [{ id: 'sub-racas', label: 'Sub-raças' }]
          : []),
        ...(hasEvolutions ? [{ id: 'evolucoes', label: 'Evoluções' }] : []),
      ]
    : [
        { id: 'tracos', label: 'Traços' },
        { id: 'habilidades', label: mixed ? 'Regras' : 'Habilidades' },
        { id: 'cronica', label: 'Crônica' },
        ...(hasSubs || canEdit
          ? [{ id: 'sub-racas', label: 'Sub-raças' }]
          : []),
        ...(hasEvolutions ? [{ id: 'evolucoes', label: 'Evoluções' }] : []),
      ];

  const pickSub = (slug: string) => {
    data.selectSub(slug);
    document.getElementById('sub-racas')?.scrollIntoView({ block: 'start' });
  };

  /** Seção de texto corrido (raça 2.0): título, lápis do admin e o texto. */
  const textSection = (
    id: string,
    title: string,
    text: string | undefined,
    first = false
  ) =>
    text ? (
      <section id={id} aria-labelledby={`race-h-${id}`}>
        <div className={handles.raceSecHead}>
          <h2 id={`race-h-${id}`}>{title}</h2>
          {canEdit && (
            <RaceIconButton
              small
              label={`Editar ${title}`}
              icon={<PencilIcon />}
              onClick={actions.editLore}
            />
          )}
        </div>
        <Prose text={text} first={first} />
      </section>
    ) : null;

  return (
    <TraitCategoryContext value={category.context}>
      <div className={handles.raceDetail}>
        {!choice && !preview && (
          <TopBar sections={sections} basePath={basePath} />
        )}
        {canEdit && (
          <AdminStrip
            race={race}
            onArtsConverted={() => void data.refresh('Artes convertidas.')}
            sourceUrl={race.sourceUrl}
            managed={race.managed}
            onReimport={actions.reimport}
            onDelete={actions.deleteRace}
          />
        )}

        {choice && (
          <ChoiceStrip
            race={race}
            choice={choice}
            focusedSub={sub?.slug}
            onFocusSub={data.selectSub}
          />
        )}

        <Hero
          race={race}
          imageIndex={imageIndex}
          onPickImage={setImageIndex}
          actions={actions}
        />

        <div className={handles.raceStage}>
          {current && (
            <div className={handles.raceAmbient} aria-hidden="true">
              <RaceArt
                key={current.url}
                image={current}
                label={race.name}
                crest={race.crest}
              />
            </div>
          )}
          <div className={handles.raceBody}>
            <Sheet
              race={race}
              canEdit={canEdit}
              onEdit={managed ? actions.editInfo : actions.editTraits}
            />

            <div className={handles.raceMain}>
              {canEdit && data.warnings.length > 0 && (
                <div className={handles.raceWarn} role="note">
                  <span>Avisos da importação · só admin vê</span>
                  {data.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                  <p>
                    O parser leu algo que não soube encaixar. Confira no tópico
                    e corrija na seção certa.
                  </p>
                </div>
              )}

              {managed &&
                textSection('apresentacao', 'Apresentação', race.history, true)}

              <section id="habilidades" aria-labelledby="race-h-hab">
                {mixed ? (
                  <>
                    <div className={handles.raceSecHead}>
                      <h2 id="race-h-hab">Regras de escolha</h2>
                      <small>esta raça não tem habilidades próprias</small>
                    </div>
                    <ChoiceRules
                      rules={race.choiceRules ?? []}
                      actions={actions}
                      choice={choice}
                      raceSlug={race.slug}
                    />
                  </>
                ) : (
                  <>
                    <div className={handles.raceSecHead}>
                      <h2 id="race-h-hab">
                        {managed
                          ? 'Características compartilhadas'
                          : 'Habilidades raciais'}
                      </h2>
                      <small>
                        {plural(abilityCount, 'habilidade', 'habilidades')}
                        {managed &&
                          hasSubs &&
                          ' · herdadas por todas as sub-raças'}
                      </small>
                    </div>
                    {category.context && (
                      <CategoryLegend
                        failed={category.failed}
                        loading={category.loading}
                        onRetry={category.retry}
                      />
                    )}
                    {!managed && ((race.notes?.length ?? 0) > 0 || canEdit) && (
                      <div className={handles.raceNotes}>
                        {(race.notes ?? []).map((n) => (
                          <p key={n}>{n}</p>
                        ))}
                        {canEdit && (
                          <span className={handles.raceNotesEdit}>
                            {race.notes?.length ? (
                              <RaceIconButton
                                small
                                label="Editar notas de introdução"
                                icon={<PencilIcon />}
                                onClick={actions.editNotes}
                              />
                            ) : (
                              <RaceGhostAdd
                                label="Nota de introdução"
                                onClick={actions.editNotes}
                              />
                            )}
                          </span>
                        )}
                      </div>
                    )}
                    {hasSubs && (!managed || hasAptTable) && (
                      <div className={handles.raceTier}>
                        {managed
                          ? 'Aptidões Raciais é um pacote só, definido pela sub-raça'
                          : 'Comum a todas as sub-raças · soma-se às da sub-raça escolhida'}
                      </div>
                    )}
                    <Abilities
                      traits={race.traits}
                      scope="race"
                      actions={actions}
                      race={race}
                      currentSub={sub?.slug}
                      onSelectSub={pickSub}
                    />
                    {((race.baseOnlyTraits?.length ?? 0) > 0 ||
                      (canEdit && hasSubs)) && (
                      <div
                        className={handles.raceBaseOnly}
                        role="group"
                        aria-labelledby="race-h-base"
                      >
                        <header className={handles.raceBaseOnlyHead}>
                          <div>
                            <h3 id="race-h-base">Só da raça base</h3>
                            <span className={handles.racePillBase}>
                              Sem sub-raça
                            </span>
                          </div>
                          <p>
                            Valem apenas para quem é {race.name} sem escolher
                            sub-raça. Quem escolhe uma sub-raça não recebe
                            estas; recebe as comuns acima somadas às da
                            sub-raça.
                          </p>
                        </header>
                        <Abilities
                          traits={race.baseOnlyTraits ?? []}
                          scope="base"
                          actions={actions}
                        />
                      </div>
                    )}
                  </>
                )}
              </section>

              {managed ? (
                <>
                  {hasBoard && (
                    <section id="quadro" aria-labelledby="race-h-quadro">
                      <div className={handles.raceSecHead}>
                        <h2 id="race-h-quadro">Quadro das sub-raças</h2>
                        <small>
                          altura, longevidade, deslocamento e quem pode escolher
                        </small>
                      </div>
                      <Board
                        race={race}
                        currentSub={sub?.slug}
                        onSelectSub={pickSub}
                      />
                    </section>
                  )}
                  {hasLineages && (
                    <section id="linhagens" aria-labelledby="race-h-linhagens">
                      <div className={handles.raceSecHead}>
                        <h2 id="race-h-linhagens">Linhagens dracônicas</h2>
                        <small>
                          {race.lineages?.length} · escolha separada da sub-raça
                        </small>
                        {canEdit && (
                          <RaceIconButton
                            small
                            label="Editar linhagens"
                            icon={<PencilIcon />}
                            onClick={actions.editLineages}
                          />
                        )}
                      </div>
                      {(race.notes?.length ?? 0) > 1 && (
                        <p className={handles.raceLineNote}>
                          {race.notes?.[1]}
                        </p>
                      )}
                      <LineageTable lineages={race.lineages ?? []} />
                      {race.notes?.slice(2).map((n) => (
                        <p key={n} className={handles.raceLineNote}>
                          {n}
                        </p>
                      ))}
                    </section>
                  )}
                  {textSection(
                    'anatomia',
                    race.slug === 'draconatos'
                      ? 'Anatomia dracônica'
                      : 'Características físicas',
                    race.physical
                  )}
                  {textSection('cultura', 'Cultura e costumes', race.behavior)}
                </>
              ) : (
                <section id="cronica" aria-labelledby="race-h-cron">
                  <div className={handles.raceSecHead}>
                    <h2 id="race-h-cron">Crônica</h2>
                    {canEdit && (
                      <RaceIconButton
                        small
                        label="Editar crônica"
                        icon={<PencilIcon />}
                        onClick={actions.editLore}
                      />
                    )}
                  </div>
                  <Lore race={race} />
                </section>
              )}
            </div>
          </div>
        </div>

        {(hasSubs || canEdit) && (
          <Lineage
            race={race}
            selectedSlug={sub?.slug}
            onSelect={data.selectSub}
            actions={actions}
          />
        )}

        {hasEvolutions && (
          <Evolutions
            race={race}
            current={data.evo?.slug}
            onSelect={data.selectEvo}
            actions={actions}
            cross={cross}
            initialCross={initialCross}
          />
        )}

        <EditorHost
          editing={editing}
          data={data}
          actions={actions}
          onClose={close}
          onAskRemoval={setRemoving}
          onImagesSaved={() => setImageIndex(0)}
        />

        <ConfirmModal
          isOpen={removing !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() => removing?.confirm()}
          title={removing?.title ?? ''}
          message={removing?.message}
          confirmLabel={removing?.confirmLabel}
        />

        {(data.notice || (data.error && !editing)) && (
          <div
            className={`${handles.raceToast}${
              data.error && !editing
                ? ` ${applyModifiers(handles.raceToast, 'error')}`
                : ''
            }`}
            role="status"
          >
            {data.error && !editing ? data.error : data.notice}
          </div>
        )}
      </div>
    </TraitCategoryContext>
  );
};

export default RaceData;
