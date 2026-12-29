'use client';

import type { ISummon, TUse } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { USE_NAMES } from '@/lib/summon/labels';
import { usesOf } from '@/lib/summon/uses';
import ImageField from '../../ImageField';
import InlineNotice from '../../InlineNotice';
import Segmented from '../../Segmented';
import AreaInput from '../AreaInput';
import { contextOf } from '../creatureContext';
import DietFields from '../DietFields';
import {
  compactSummoning,
  placeOf,
  put,
  SUMMONING_GROUPS,
  type TSummoningGroup,
} from '../draft';
import { SummonFormContext } from '../formContext';
import FormsSection from '../FormsSection';
import { countOverrides, setUseText, toggleUse } from '../layers';
import LayerText from '../LayerText';
import OriginSection from '../OriginSection';
import PowersSection from '../PowersSection';
import ProgressionSection from '../ProgressionSection';
import SummoningFields from '../SummoningFields';
import TestPanel from '../TestPanel';
import TextInput from '../TextInput';
import UsesSection from '../UsesSection';
import YieldFields from '../YieldFields';
import { useSummonEditForm, type ISummonFormState } from '../useSummonEditForm';
import SummonEditFormHandles from '../handles';
import EditorHandles from './handles';

const IDENTITY = [
  ['name', 'Nome da espécie'],
  ['title', 'Título'],
  ['family', 'Família'],
  ['nature', 'Natureza'],
  ['element', 'Elemento'],
  ['role', 'Papel'],
  ['habitat', 'Habitat'],
] as const;

const STATUS = [
  { value: 'draft', label: 'Rascunho' },
  { value: 'published', label: 'Publicada' },
];

interface IProps {
  initial: ISummon;
  /** The species as it was opened, to tell whether anything changed. */
  opened?: ISummon;
  mode: 'create' | 'edit';
  onChange?: (data: ISummon) => void;
  onClose: () => void;
  onCancel?: () => void;
  onStateChange?: (state: ISummonFormState) => void;
}

const Editor = ({
  initial,
  opened,
  mode,
  onChange,
  onClose,
  onCancel,
  onStateChange,
}: IProps) => {
  const root = useCssHandles(SummonEditFormHandles);
  const handles = useCssHandles(EditorHandles);
  // The ref apart, so that the rest can be read while rendering.
  const { formRef, ...form } = useSummonEditForm({
    initial,
    opened,
    mode,
    onClose,
    onChange,
    onStateChange,
  });
  const { draft, change, test, errors, saving, use } = form;
  const species = contextOf(draft, undefined, test);
  const uses = usesOf(draft);
  const summons = uses.includes('summon');
  const animal = uses.includes('animal');
  // Free traits and actions: the Bestiary's kind of text.
  const entries =
    animal ||
    draft.forms.some(
      ({ sheet }) =>
        sheet.traits || sheet.actions || sheet.bonusActions || sheet.reactions
    );

  const field = <K extends keyof ISummon>(key: K) => ({
    path: key,
    onChange: (next: string) =>
      change((d) =>
        // The name is required, so it stays even when empty.
        key === 'name' ? { ...d, name: next } : put(d, key, next as ISummon[K])
      ),
  });

  const summoningChange = (next: ISummon['summoning']) =>
    change((d) => put(d, 'summoning', compactSummoning(next)));

  return (
    <SummonFormContext.Provider value={form.byPath}>
      <form
        ref={formRef}
        className={root.summonEditForm}
        onSubmit={form.submit}
        noValidate
        // Enter in a field must not save and close a half-written species.
        onKeyDown={(e) => {
          const target = e.target as HTMLInputElement;
          if (e.key === 'Enter' && target.tagName === 'INPUT') {
            e.preventDefault();
          }
        }}
      >
        <div className={handles.smfSticky}>
          {uses.length > 1 && (
            <div
              className={`${handles.smfContext}${use ? ` ${applyModifiers(handles.smfContext, 'use')}` : ''}`}
            >
              <Segmented
                label="O que você está editando"
                value={use ?? ''}
                options={[
                  { value: '', label: 'Ficha comum' },
                  ...(['summon', 'animal'] as const).map((u) => ({
                    value: u,
                    label: `Só como ${USE_NAMES[u]}`,
                    ...(countOverrides(draft, u)
                      ? { count: countOverrides(draft, u) }
                      : {}),
                  })),
                ]}
                onChange={(next) => form.setUse((next || null) as TUse | null)}
              />
              <p>
                {use
                  ? `O que mudar aqui vale só como ${USE_NAMES[use]}. A ficha comum fica como está.`
                  : 'Vale para os dois usos, salvo onde um deles tem valor só dele.'}
              </p>
            </div>
          )}
          <TestPanel value={test} onChange={form.setTest} />
        </div>

        <div className={handles.smfBody} inert={saving}>
          {use && (
            <div className={handles.section}>
              <h3 className={handles.sectionTitle}>Textos</h3>
              <p className={handles.smfNote}>
                Nome, família, natureza, habitat e ícone são da espécie: iguais
                nos dois usos. Mude-os na ficha comum.
              </p>
              {(
                [
                  ['role', 'Papel'],
                  ['summary', 'Resumo'],
                  ['description', 'Descrição completa'],
                ] as const
              ).map(([key, label]) => (
                <LayerText
                  key={`${use}-${key}`}
                  area={key !== 'role'}
                  tall={key === 'description'}
                  label={label}
                  path={`overrides.${use}.${key}`}
                  base={draft[key]}
                  value={draft.overrides?.[use]?.[key]}
                  useName={USE_NAMES[use]}
                  onChange={(text) =>
                    change((d) => setUseText(d, use, key, text))
                  }
                />
              ))}
            </div>
          )}

          {!use && (
            <>
              <div className={handles.section}>
                <h3 className={handles.sectionTitle}>Usos da espécie</h3>
                <UsesSection
                  draft={draft}
                  saved={mode === 'edit' ? (opened ?? initial) : undefined}
                  onToggle={(u, on) => change((d) => toggleUse(d, u, on))}
                />
              </div>

              <div className={handles.section}>
                <h3 className={handles.sectionTitle}>Identidade</h3>
                <div className={handles.smfGrid}>
                  {IDENTITY.map(([key, label]) => (
                    <TextInput
                      key={key}
                      label={label}
                      value={draft[key]}
                      {...field(key)}
                    />
                  ))}
                </div>
                <div data-path="icon">
                  <ImageField
                    value={draft.icon ?? ''}
                    aspect="square"
                    subject="ícone"
                    hint="Ícone da espécie. Opcional."
                    onUploadingChange={form.onUploading}
                    onChange={(url) => change((d) => put(d, 'icon', url))}
                  />
                </div>
                <AreaInput
                  label="Resumo"
                  value={draft.summary}
                  {...field('summary')}
                />
                <AreaInput
                  tall
                  label="Descrição completa"
                  value={draft.description}
                  {...field('description')}
                />
              </div>

              {summons && (
                <>
                  <div className={handles.section}>
                    <h3 className={handles.sectionTitle}>Origem</h3>
                    <OriginSection
                      value={draft.origin}
                      onChange={(origin) =>
                        change((d) => put(d, 'origin', origin))
                      }
                      freeClass={form.freeClass}
                      freeArchetype={form.freeArchetype}
                      onFreeClass={form.setFreeClass}
                      onFreeArchetype={form.setFreeArchetype}
                    />
                  </div>

                  <div className={handles.section} data-path="summoning">
                    <h3 className={handles.sectionTitle}>Invocação</h3>
                    {(Object.keys(SUMMONING_GROUPS) as TSummoningGroup[]).map(
                      (group) => (
                        <div key={group} className={handles.smfGroup}>
                          <h4 className={handles.smfGroupTitle}>
                            {SUMMONING_GROUPS[group].label}
                          </h4>
                          <SummoningFields
                            group={group}
                            value={draft.summoning ?? {}}
                            path="summoning"
                            context={species}
                            onChange={summoningChange}
                          />
                        </div>
                      )
                    )}
                  </div>
                </>
              )}
            </>
          )}

          <div className={handles.section}>
            <h3 className={handles.sectionTitle}>Formas</h3>
            <FormsSection
              draft={draft}
              use={use}
              bestiary={form.bestiary}
              entries={entries}
              openId={form.openForm}
              onOpen={form.setOpenForm}
              onChange={change}
              removals={form.removals}
              onRemoved={form.addRemoval}
              usage={form.formUsage}
              notes={form.notes.from === 'forms' ? form.notes.list : []}
              onNotes={(list) => form.setNotes({ from: 'forms', list })}
              invoker={test}
              onUploading={form.onUploading}
            />
          </div>

          {!use && (
            <>
              {animal && (
                <>
                  <div className={handles.section}>
                    <h3 className={handles.sectionTitle}>Alimentação</h3>
                    <DietFields
                      value={draft.diet}
                      items={form.items}
                      onChange={(diet) => change((d) => put(d, 'diet', diet))}
                    />
                  </div>
                  <div className={handles.section}>
                    <h3 className={handles.sectionTitle}>Produção em vida</h3>
                    <p className={handles.smfNote}>
                      O que se recolhe sem matar o animal: leite, ovos, lã.
                    </p>
                    <YieldFields
                      kind="products"
                      draft={draft}
                      items={form.items}
                      onChange={(list) =>
                        change((d) => put(d, 'products', list))
                      }
                    />
                  </div>
                  <div className={handles.section}>
                    <h3 className={handles.sectionTitle}>Drops após a morte</h3>
                    <p className={handles.smfNote}>
                      O que se obtém do animal morto.
                      {draft.forms.some((f) => f.monster?.useSheet) &&
                        ' Forma ligada ao Bestiário e sem drop próprio mostra os da criatura de lá.'}
                    </p>
                    <YieldFields
                      kind="drops"
                      draft={draft}
                      items={form.items}
                      onChange={(list) => change((d) => put(d, 'drops', list))}
                    />
                  </div>
                </>
              )}

              <div className={handles.section}>
                <h3 className={handles.sectionTitle}>Habilidades</h3>
                <PowersSection
                  draft={draft}
                  openId={form.openPower}
                  onOpen={form.setOpenPower}
                  onChange={change}
                  invoker={test}
                  suggested={form.suggested}
                  onSuggested={form.setSuggested}
                />
              </div>

              {summons && (
                <div className={handles.section}>
                  <h3 className={handles.sectionTitle}>Progressão</h3>
                  <ProgressionSection
                    levels={draft.levels ?? []}
                    onChange={(levels) => change((d) => ({ ...d, levels }))}
                  />
                </div>
              )}
            </>
          )}
        </div>

        <div className={handles.smfActions}>
          {(errors.length > 0 || form.message) && (
            <div className={handles.smfProblems}>
              <InlineNotice tone="error">
                {form.message ||
                  (errors.length === 1
                    ? 'Não foi salvo. Há um campo para corrigir:'
                    : `Não foi salvo. Há ${errors.length} campos para corrigir:`)}
                {!form.message &&
                  errors.slice(0, 3).map((error) => (
                    <button
                      key={error.path}
                      type="button"
                      className={handles.smfProblem}
                      onClick={() => form.goTo(error.path)}
                    >
                      {placeOf(draft, error.path)}: {error.message}
                    </button>
                  ))}
              </InlineNotice>
            </div>
          )}
          {form.notes.from === 'undo' && form.notes.list.length > 0 && (
            <div className={handles.smfProblems}>
              <InlineNotice
                tone="info"
                onDismiss={() => form.setNotes({ from: 'undo', list: [] })}
              >
                {form.notes.list.join(' ')}
              </InlineNotice>
            </div>
          )}
          {form.removals.length > 0 && (
            <button
              type="button"
              className={handles.smfProblem}
              disabled={saving}
              onClick={form.undo}
            >
              Desfazer a remoção de{' '}
              {form.removals[form.removals.length - 1].form.name ||
                'forma sem nome'}
            </button>
          )}
          <div className={handles.smfStatus} inert={saving}>
            <Segmented
              label="Situação"
              value={draft.status}
              options={STATUS}
              onChange={(status) =>
                change((d) => ({ ...d, status: status as ISummon['status'] }))
              }
            />
          </div>
          <span className={handles.smfSpacer} />
          <button
            type="button"
            className={handles.smfCancel}
            disabled={saving}
            onClick={onCancel ?? onClose}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className={handles.smfSubmit}
            disabled={saving || form.uploading}
          >
            {saving && <span className={handles.smfSpinner} />}
            {saving
              ? 'Salvando...'
              : form.uploading
                ? 'Enviando imagem...'
                : 'Salvar'}
          </button>
        </div>
      </form>
    </SummonFormContext.Provider>
  );
};

export default Editor;
