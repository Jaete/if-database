'use client';

import { useState } from 'react';
import type ITalentDoc from '@/db/talents/talent.d';
import {
  talentFromPrompt,
  talentPromptFields,
  talentSummary,
} from '@/db/l10n/talents';
import type { ITalentChoice } from '@/lib/catalogChoice';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  compendiumFromPrompt,
  compendiumPromptFields,
  statusLabel,
} from '@/lib/compendiumDoc';
import { useOptionalAuth } from '@/app/context/AuthContext';
import CompendiumImport from '../CompendiumImport';
import PromptModal from '../PromptModal';
import TalentDetail from '../TalentDetail';
import TalentChoiceList from './TalentChoiceList';
import { useTalentGrid } from './useTalentGrid';
import TalentGridHandles from './handles';
import '@/styles/components/talentGrid.scss';

/**
 * O catálogo de talentos GERAIS — os que qualquer personagem pode pegar.
 *
 * Os talentos de classe não aparecem aqui: eles vêm no tópico da própria
 * classe e moram no documento dela, onde a página de classes já os mostra.
 * Quem soma as duas listas é a ficha, na hora de escolher.
 *
 * Mesma forma do grimório, e de propósito: é o mesmo objeto de tela, uma lista
 * buscável de entradas que cabem num modal.
 */
interface IProps {
  initialTalents: ITalentDoc[];
  /** Esconde toda a edição, mesmo para quem pode editar (o embed). */
  readOnly?: boolean;
  /**
   * Seletor da ficha: a lista passa a ser a de `choice.options` (gerais mais os
   * da classe), sem as ferramentas de admin.
   */
  choice?: ITalentChoice;
}

const TalentGrid = ({ initialTalents, readOnly = false, choice }: IProps) => {
  const handles = useCssHandles(TalentGridHandles);
  // Sem isto, quem só lê vê os botões de escrita e leva 403 ao clicar. A
  // guarda de verdade é a da rota; esta é a afordância. O embed não tem
  // AuthProvider: sem contexto, ninguém edita.
  const auth = useOptionalAuth();
  const canEdit = !readOnly && !choice && (auth?.canEdit ?? false);
  const {
    talents,
    visible,
    categories,
    query,
    setQuery,
    status,
    setStatus,
    reload,
    category,
    setCategory,
    feedback,
    save,
    remove,
    importTopic,
  } = useTalentGrid(initialTalents);

  // `null` = fechado, `undefined` = talento novo.
  const [editing, setEditing] = useState<ITalentDoc | undefined | null>(null);
  const [importing, setImporting] = useState(false);
  const [importingDoc, setImportingDoc] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewing, setViewing] = useState<ITalentDoc | null>(null);

  if (choice) return <TalentChoiceList choice={choice} />;

  const closeForm = () => {
    setEditing(null);
    setFormError('');
  };

  const submitForm = async (values: Record<string, string>) => {
    const record = editing ?? undefined;
    let extra: Partial<ITalentDoc>;
    try {
      extra = compendiumFromPrompt(
        'talents',
        values,
        record
      ) as Partial<ITalentDoc>;
    } catch (error) {
      setFormError((error as Error).message);
      return;
    }
    const error = await save({ ...talentFromPrompt(values), ...extra }, record);
    if (error) setFormError(error);
    else closeForm();
  };

  const [nameField, ...oldFields] = talentPromptFields(editing ?? undefined);
  const [statusField, ...newFields] = compendiumPromptFields(
    'talents',
    editing ?? undefined
  );
  const formFields = [nameField, statusField, ...oldFields, ...newFields];

  return (
    <div className={handles.grimoire}>
      <header className={handles.grimoireHeader}>
        <h1 className={handles.grimoireTitle}>TALENTOS</h1>
        <p className={handles.grimoireSubtitle}>
          Talentos gerais de Terralém. Os de classe ficam no códice da classe e
          se somam a estes na hora de escolher.
        </p>
      </header>

      <div className={handles.grimoireTools}>
        <input
          className={handles.grimoireSearch}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar talento pelo nome..."
          aria-label="Buscar talento pelo nome"
        />
        <select
          className={handles.talentFilter}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label="Filtrar por categoria"
        >
          <option value="">Todas as categorias</option>
          {categories.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {canEdit && (
          <div className={handles.grimoireActions}>
            <select
              className={handles.talentFilter}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos os estados</option>
              <option value="published">Publicados</option>
              <option value="draft">Rascunhos</option>
              <option value="archived">Arquivados</option>
            </select>
            <button
              type="button"
              className={handles.grimoireImport}
              onClick={() => setImportingDoc(true)}
            >
              IMPORTAR .MD
            </button>
            <button
              type="button"
              className={handles.grimoireImport}
              onClick={() => setImporting(true)}
            >
              IMPORTAR DO FÓRUM
            </button>
            <button
              type="button"
              className={handles.grimoireButton}
              onClick={() => setEditing(undefined)}
            >
              NOVO TALENTO
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <p
          className={`${handles.grimoireFeedback}${
            feedback.isError ? ` ${handles.grimoireFeedbackError}` : ''
          }`}
          role="status"
        >
          {feedback.text}
        </p>
      )}

      <p className={handles.grimoireCount}>
        {`${visible.length} de ${talents.length} talento(s)`}
      </p>

      <ul className={handles.grimoireList}>
        {visible.length === 0 && (
          <li className={handles.grimoireEmpty}>
            Nenhum talento encontrado. Importe o tópico do fórum para começar.
          </li>
        )}
        {visible.map((talent) => (
          <li key={talent.slug}>
            <button
              type="button"
              className={handles.grimoireRow}
              onClick={() =>
                canEdit ? setEditing(talent) : setViewing(talent)
              }
            >
              <span className={handles.talentCategory}>
                {talent.category ?? '—'}
              </span>
              <span className={handles.grimoireName}>
                {talent.name}
                {talent.status && talent.status !== 'published' && (
                  <span className={handles.talentStatus}>
                    {statusLabel(talent.status)}
                  </span>
                )}
              </span>
              <span className={handles.grimoireMeta}>
                {talent.summary || talentSummary(talent)}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <PromptModal
        isOpen={editing !== null}
        onClose={closeForm}
        title={editing ? 'Editar talento' : 'Novo talento'}
        confirmLabel={editing ? 'Salvar' : 'Adicionar'}
        fields={formFields}
        keepOpen
        error={formError}
        onDelete={editing ? () => remove(editing) : undefined}
        deleteLabel="Excluir do catálogo"
        onSubmit={submitForm}
      />

      {viewing && (
        <TalentDetail talent={viewing} onClose={() => setViewing(null)} />
      )}

      {importingDoc && (
        <CompendiumImport
          kind="talents"
          onClose={() => setImportingDoc(false)}
          onDone={reload}
        />
      )}

      <PromptModal
        isOpen={importing}
        onClose={() => setImporting(false)}
        title="Importar talentos do fórum"
        confirmLabel="Importar"
        fields={[
          {
            name: 'url',
            label: 'Link do tópico de talentos',
            required: true,
            placeholder: 'https://isekaifantasy.forumbrasil.net/t302-talentos',
          },
        ]}
        onSubmit={(values) => importTopic(values.url)}
      />
    </div>
  );
};

export default TalentGrid;
