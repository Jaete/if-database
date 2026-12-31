'use client';

import { useState } from 'react';
import { stripMarks } from '@/lib/gameText/plain';
import { useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon, EyeIcon } from '../../Icons';
import Modal from '@/components/Modal';
import GameText from '../../GameText';
import DetailCard from '../DetailCard';
import { useSideReader } from '../useSideReader';
import ArchetypePicker from './ArchetypePicker';
import { useArchetype } from './useArchetype';
import { useCatalogRequest } from '../CatalogLayerContext';
import { useEditing } from '../EditingContext';
import { branchUseLabel } from '../useArchetypeBranches';
import ArchetypePanelHandles from './handles';

/**
 * O arquétipo do personagem: a subclasse que ele escolheu e as habilidades
 * dela que foi pegando.
 *
 * Tem tela própria, e não um grupo dentro de Habilidades, porque é a única
 * parte da classe onde a ficha DECIDE em vez de receber — e porque o que ela
 * decide tem teto: a tabela da classe diz quantas habilidades cabem no nível
 * atual, e esse número precisa de um lugar onde apareça.
 *
 * A tela só existe para quem já alcançou o nível de escolha; quem a alcança é
 * o menu, em `buildMenu`.
 */
const ArchetypePanel = () => {
  const handles = useCssHandles(ArchetypePanelHandles);
  const { editable, isDirtyUnder, revertField } = useEditing();
  const catalog = useCatalogRequest();
  const [picking, setPicking] = useState(false);
  const reader = useSideReader<{ name: string; description?: string }>();
  const archetype = useArchetype();
  const shown =
    archetype.rows.find((row) => row.name === reader.selectedKey) ??
    archetype.rows[0];

  return (
    <>
      <div className={handles.sheetMasterLayout}>
        <div className={handles.sheetMasterList} data-listnav>
          <div
            className={handles.sheetMasterGroup}
            role="group"
            aria-label="Arquétipo"
          >
            <span className={handles.sheetCaption}>Arquétipo</span>

            <div className={handles.sheetMasterRow}>
              <span className={handles.sheetMasterName}>
                {archetype.name || 'Nenhum arquétipo escolhido'}
              </span>
              {editable && (
                <button
                  type="button"
                  className={handles.sheetArchetypeChange}
                  onClick={() => catalog.open({ kind: 'archetype' })}
                >
                  {archetype.slug ? 'Trocar arquétipo' : 'Escolher arquétipo'}
                </button>
              )}
            </div>
            {editable && isDirtyUnder('archetype') && (
              <span className={handles.sheetArchetypePending}>
                <span>não salvo</span>
                <button type="button" onClick={() => revertField('archetype')}>
                  Desfazer
                </button>
              </span>
            )}

            {archetype.description && (
              <div className={handles.sheetArchetypeNote}>
                <GameText text={archetype.description} />
              </div>
            )}
          </div>

          {archetype.branchLevels.length > 0 && (
            <div
              className={handles.sheetMasterGroup}
              role="group"
              aria-label="Níveis de arquétipo ou talento"
            >
              <span className={handles.sheetCaption}>Arquétipo ou talento</span>
              {archetype.branchLevels.map((lv) => (
                <div key={lv} className={handles.sheetMasterRow}>
                  <span className={handles.sheetMasterName}>
                    {`Nível ${lv} · ${branchUseLabel(archetype.branches.branchAt(lv))}`}
                  </span>
                  {editable && (
                    <button
                      type="button"
                      className={handles.sheetArchetypeChange}
                      onClick={() => archetype.branches.cycle(lv)}
                    >
                      Alternar ramo
                    </button>
                  )}
                </div>
              ))}
              {editable && isDirtyUnder('archetypeOrTalent') && (
                <span className={handles.sheetArchetypePending}>
                  <span>não salvo</span>
                  <button
                    type="button"
                    onClick={() => revertField('archetypeOrTalent')}
                  >
                    Desfazer
                  </button>
                </span>
              )}
            </div>
          )}

          <div
            className={handles.sheetMasterGroup}
            role="group"
            aria-label="Habilidades do arquétipo"
          >
            <span className={handles.sheetCaption}>
              {`Habilidades · ${archetype.rows.length}/${archetype.featureSlots}`}
            </span>

            {archetype.rows.map((row) => (
              <div
                key={row.name}
                className={handles.sheetMasterRow}
                data-current={row.name === shown?.name || undefined}
                onClick={() => reader.preview(row.name)}
                onMouseEnter={() => reader.preview(row.name)}
                onFocus={() => reader.preview(row.name)}
              >
                <span className={handles.sheetMasterName}>
                  <span>{row.name}</span>
                  {row.description && (
                    <span className={handles.sheetMasterSummary}>
                      {stripMarks(row.description)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className={handles.sheetMasterRead}
                  data-opt
                  onClick={() => reader.open(row.name, row)}
                  aria-label={`Ler ${row.name}`}
                >
                  <EyeIcon />
                </button>
                {editable && (
                  <button
                    type="button"
                    className={handles.sheetMasterEdit}
                    onClick={() => archetype.remove(row.name)}
                    aria-label={`Remover ${row.name}`}
                  >
                    <CloseIcon />
                  </button>
                )}
              </div>
            ))}

            {archetype.rows.length === 0 && (
              <p className={handles.sheetEmpty}>
                {archetype.slug
                  ? 'Nenhuma habilidade escolhida.'
                  : 'Escolha um arquétipo para abrir as habilidades.'}
              </p>
            )}

            {/* Sem arquétipo escolhido não há de onde escolher habilidade. */}
            {editable && archetype.slug && (
              <button
                type="button"
                className={handles.sheetMasterAdd}
                onClick={() => setPicking(true)}
              >
                {`+ Escolher habilidade (${archetype.rows.length}/${archetype.featureSlots})`}
              </button>
            )}
          </div>
        </div>
        <DetailCard
          id={reader.detailId}
          kicker={shown ? archetype.name || 'Arquétipo' : 'Arquétipo'}
          title={
            shown?.name ?? (archetype.name || 'Nenhum arquétipo escolhido')
          }
          text={shown ? shown.description : archetype.description}
        />
      </div>

      <ArchetypePicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        archetype={archetype.name}
        features={archetype.features}
        taken={archetype.taken}
        remaining={archetype.remaining}
        onPick={(name) => {
          archetype.add(name);
          setPicking(false);
        }}
      />

      <Modal
        isOpen={reader.reading !== null}
        onClose={() => reader.setReading(null)}
        title={reader.reading?.name}
      >
        {reader.reading && (
          <div className={handles.sheetReader}>
            <span className={handles.sheetReaderKicker}>
              {archetype.name || 'Arquétipo'}
            </span>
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
    </>
  );
};

export default ArchetypePanel;
