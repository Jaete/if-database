'use client';

import type { ISummon, ISummonForm, TUse } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IInvokerContext } from '@/lib/summon/formula';
import {
  kindOf,
  STAGE_LABELS,
  USE_NAMES,
  VARIANT_LABELS,
} from '@/lib/summon/labels';
import { effectiveForm } from '@/lib/summon/resolve';
import { hiddenFormIds, lineageOf, originIndex } from '@/lib/summon/tree';
import { usesOf } from '@/lib/summon/uses';
import ImageField from '../../../ImageField';
import InlineNotice from '../../../InlineNotice';
import Segmented from '../../../Segmented';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EyeOffIcon,
  TrashIcon,
} from '../../../Icons';
import SummonPortraitIcon from '../../../Icons/SummonPortraitIcon';
import AreaInput from '../../AreaInput';
import CheckboxInput from '../../CheckboxInput';
import { contextOf } from '../../creatureContext';
import {
  asSaved,
  hasBlank,
  inheritedBy,
  isOwn,
  patchForm,
  put,
  setGroupOwn,
  setPowerForm,
  SHEET_GROUPS,
  SUMMONING_GROUPS,
  type TSheetGroup,
  type TSummoningGroup,
} from '../../draft';
import {
  countFormOverride,
  leaksOf,
  perField,
  setOriginForm,
  setUseForm,
  setVariant,
  type TFormSource,
} from '../../layers';
import LayerText from '../../LayerText';
import LeafSheet from '../../LeafSheet';
import MonsterRef from '../../MonsterRef';
import NumberInput from '../../NumberInput';
import SelectInput from '../../SelectInput';
import SheetFields from '../../SheetFields';
import SummoningFields from '../../SummoningFields';
import TextInput from '../../TextInput';
import type { IBestiary } from '../../useBestiary';
import FormCardHandles from './handles';

interface IProps {
  draft: ISummon;
  /** Editing only what one use says; absent for the common sheet. */
  use?: TUse;
  bestiary: IBestiary;
  /** Links that use the saved form. */
  users: number;
  /** Whether the free traits and actions are on the form. */
  entries: boolean;
  index: number;
  open: boolean;
  onToggle: () => void;
  onChange: (change: (draft: ISummon) => ISummon) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  /** Why the form could not be removed. */
  blocked?: string;
  invoker: IInvokerContext;
  onUploading: (uploading: boolean) => void;
}

const BLANK_HINT = 'O que ficar em branco volta a herdar ao salvar.';

const OWN_OPTIONS = [
  { value: 'inherited', label: 'Herdado' },
  { value: 'own', label: 'Próprio' },
];

const FormCard = ({
  draft,
  use,
  bestiary,
  users,
  entries,
  index,
  open,
  onToggle,
  onChange,
  onMove,
  onRemove,
  blocked,
  invoker,
  onUploading,
}: IProps) => {
  const handles = useCssHandles(FormCardHandles);
  const form = draft.forms[index];
  const first = index === 0;
  const source: TFormSource = { ...draft, monsters: bestiary.byForm };
  const inherited = inheritedBy(source, index);
  const image = effectiveForm(
    { ...asSaved(source), monsters: bestiary.byForm } as TFormSource,
    form.id,
    use
  )?.image;
  const label = form.name || 'Forma sem nome';
  const path = `forms[${index}]`;
  const previous =
    draft.forms[originIndex(draft.forms, index)]?.name || 'forma anterior';
  const hidden = hiddenFormIds(draft.forms);
  const line = lineageOf(draft.forms, index);
  /** The closest one of the lineage whose mark hides this one. */
  const hiddenBy = [...line].reverse().find((f) => f.hidden);
  const byField = perField(draft, index, use);
  const override = use ? draft.overrides?.[use]?.forms?.[form.id] : undefined;
  const monster = form.monster?.id;
  const lost =
    !!monster &&
    !!bestiary.index &&
    !bestiary.index.some((m) => String(m._id) === monster);
  const leaks = use ? [] : leaksOf(draft, form.id);
  // Written by id: an upload may finish after the forms moved.
  const set = (change: (f: ISummonForm) => ISummonForm) =>
    onChange((d) =>
      patchForm(
        d,
        d.forms.findIndex((f) => f.id === form.id),
        change
      )
    );

  const owned = [
    ...(form.image ? ['imagem'] : []),
    ...Object.values(SHEET_GROUPS)
      .filter((g) => isOwn(form.sheet, g.keys))
      .map((g) => g.short),
    ...(form.summoning ? ['invocação'] : []),
  ];
  const changes = countFormOverride(override);
  const summary = use
    ? changes
      ? `${changes} ${changes === 1 ? 'campo muda' : 'campos mudam'} só como ${USE_NAMES[use]}`
      : 'Igual à ficha comum'
    : [
        `${form.level ? `Nível ${form.level}. ` : ''}${
          form.monster?.useSheet && !lost
            ? owned.length
              ? `Muda: ${owned.join(', ')}`
              : 'Segue a ficha do Bestiário'
            : first
              ? 'Define todos os valores'
              : owned.length
                ? `Muda: ${owned.join(', ')}`
                : `Herda tudo de ${previous}`
        }`,
        kindOf(form),
        form.parentId && `Vem de ${previous}`,
        monster && (lost ? 'referência perdida' : 'ligada ao Bestiário'),
        users && `em uso por ${users} ${users === 1 ? 'vínculo' : 'vínculos'}`,
      ]
        .filter(Boolean)
        .join('. ');

  const context = open ? contextOf(source, form.id, invoker, use) : { invoker };

  const ownership = (
    title: string,
    own: boolean,
    change: (next: boolean) => void,
    toggle = true
  ) => (
    <div className={handles.smfGroupHead}>
      <h4 className={handles.smfGroupTitle}>{title}</h4>
      {toggle && (
        <Segmented
          label={title}
          value={own ? 'own' : 'inherited'}
          options={OWN_OPTIONS}
          // Choosing what is already chosen changes nothing.
          onChange={(next) =>
            (next === 'own') !== own && change(next === 'own')
          }
        />
      )}
    </div>
  );

  const thumb = image ? (
    <span
      className={handles.smfThumb}
      style={{ backgroundImage: `url(${JSON.stringify(image)})` }}
      aria-hidden="true"
    />
  ) : (
    <span className={handles.smfThumb} aria-hidden="true">
      <SummonPortraitIcon className={handles.smfThumbArt} />
    </span>
  );

  return (
    <div
      className={`${handles.smfCard}${!use && hidden.has(form.id) ? ` ${applyModifiers(handles.smfCard, 'hidden')}` : ''}`}
      data-path={path}
      // Branches sit a step in from their origin.
      data-depth={Math.min(line.filter((f) => f.parentId).length, 2)}
    >
      <div className={handles.smfCardHead}>
        {thumb}
        <button
          type="button"
          className={handles.smfCardOpen}
          aria-expanded={open}
          onClick={onToggle}
        >
          {label}
          <small className={handles.smfCardMeta}>{summary}</small>
          {hidden.has(form.id) && (
            <span className={handles.smfSeal}>
              <EyeOffIcon />
              {form.hidden ? 'Oculta' : 'Oculta pela origem'}
            </span>
          )}
        </button>
        <span className={handles.smfTools}>
          {!use && (
            <>
              <button
                type="button"
                className={handles.smfTool}
                aria-label={`Subir ${label}`}
                disabled={first}
                onClick={() => onMove(-1)}
              >
                <ArrowUpIcon />
              </button>
              <button
                type="button"
                className={handles.smfTool}
                aria-label={`Descer ${label}`}
                disabled={index === draft.forms.length - 1}
                onClick={() => onMove(1)}
              >
                <ArrowDownIcon />
              </button>
              <button
                type="button"
                className={`${handles.smfTool} ${applyModifiers(handles.smfTool, 'danger')}`}
                aria-label={`Remover ${label}`}
                onClick={onRemove}
              >
                <TrashIcon />
              </button>
            </>
          )}
          <button
            type="button"
            className={handles.smfTool}
            aria-label={`${open ? 'Fechar' : 'Editar'} ${label}`}
            aria-expanded={open}
            onClick={onToggle}
          >
            <ChevronDownIcon />
          </button>
        </span>
      </div>

      {blocked && (
        <div className={handles.smfFormsNotice}>
          <InlineNotice tone="error">{blocked}</InlineNotice>
        </div>
      )}

      {open && use && (
        <div className={handles.smfCardBody}>
          <LayerText
            area
            label="Texto desta forma"
            path={`overrides.${use}.forms.${form.id}.description`}
            base={form.description}
            value={override?.description}
            useName={USE_NAMES[use]}
            onChange={(text) =>
              onChange((d) =>
                setUseForm(d, use, form.id, (o) => put(o, 'description', text))
              )
            }
          />
          <div
            className={handles.smfGroup}
            data-path={`overrides.${use}.forms.${form.id}.image`}
          >
            {ownership('Imagem', false, () => {}, false)}
            <ImageField
              value={override?.image ?? ''}
              subject={`${label}, só como ${USE_NAMES[use]}`}
              hint={
                override?.image
                  ? `Aparece só como ${USE_NAMES[use]}.`
                  : 'Igual à ficha comum.'
              }
              onUploadingChange={onUploading}
              onChange={(url) =>
                onChange((d) =>
                  setUseForm(d, use, form.id, (o) => put(o, 'image', url))
                )
              }
            />
            {override?.image && (
              <button
                type="button"
                className={handles.smfFormsLink}
                onClick={() =>
                  onChange((d) =>
                    setUseForm(d, use, form.id, (o) =>
                      put(o, 'image', undefined)
                    )
                  )
                }
              >
                Voltar à imagem comum
              </button>
            )}
          </div>
          <LeafSheet
            source={source}
            index={index}
            use={use}
            context={context}
            entries={entries}
            onChange={(change) =>
              onChange((d) =>
                setUseForm(d, use, form.id, (o) => ({
                  ...o,
                  sheet: change(o.sheet ?? {}),
                }))
              )
            }
          />
        </div>
      )}

      {open && !use && (
        <div className={handles.smfCardBody}>
          <div className={handles.smfPair}>
            <TextInput
              label="Nome da forma"
              path={`${path}.name`}
              value={form.name}
              onChange={(name) => set((f) => ({ ...f, name }))}
            />
            <NumberInput
              label="Nível"
              path={`${path}.level`}
              value={form.level}
              onChange={(level) => set((f) => put(f, 'level', level))}
            />
          </div>
          <div className={handles.smfPair}>
            {!first && (
              <SelectInput
                label="Lugar na evolução"
                path={`${path}.variant`}
                value={form.variant ?? ''}
                options={[
                  ['', 'Linha principal'],
                  ...Object.entries(VARIANT_LABELS),
                ]}
                onChange={(variant) =>
                  onChange((d) =>
                    setVariant(
                      d,
                      form.id,
                      variant as NonNullable<ISummonForm['variant']> | ''
                    )
                  )
                }
              />
            )}
            {form.variant || form.parentId ? (
              <SelectInput
                label="Evolui de"
                path={`${path}.parentId`}
                value={form.parentId ?? ''}
                options={draft.forms
                  .slice(0, index)
                  .map((f, i) => [f.id, f.name || `Forma ${i + 1}`] as const)}
                onChange={(parentId) =>
                  onChange((d) => setOriginForm(d, form.id, parentId))
                }
              />
            ) : (
              <SelectInput
                label="Fase"
                path={`${path}.stage`}
                value={form.stage ?? ''}
                options={[['', 'Sem fase'], ...Object.entries(STAGE_LABELS)]}
                onChange={(stage) =>
                  set((f) => put(f, 'stage', stage as ISummonForm['stage']))
                }
              />
            )}
          </div>
          {!first && (
            <>
              <AreaInput
                label="Como evolui"
                path={`${path}.evolution`}
                value={form.evolution}
                onChange={(text) => set((f) => put(f, 'evolution', text))}
              />
              <p className={handles.smfFormsHint}>
                A condição para chegar a esta forma. O jogador lê, se a forma
                estiver visível.
              </p>
            </>
          )}
          <AreaInput
            label="Texto desta forma"
            path={`${path}.description`}
            value={form.description}
            onChange={(text) => set((f) => put(f, 'description', text))}
          />

          {!first && (
            <div className={handles.smfGroup} data-path={`${path}.hidden`}>
              <div className={handles.smfGroupHead}>
                <h4 className={handles.smfGroupTitle}>Visibilidade</h4>
                <Segmented
                  label="Visibilidade"
                  value={form.hidden ? 'hidden' : 'shown'}
                  options={[
                    { value: 'shown', label: 'Visível' },
                    { value: 'hidden', label: 'Oculta' },
                  ]}
                  onChange={(next) =>
                    set((f) =>
                      put(f, 'hidden', next === 'hidden' ? true : undefined)
                    )
                  }
                />
              </div>
              <p className={handles.smfFormsHint}>
                {hiddenBy && !form.hidden
                  ? `Já fica oculta por causa de ${hiddenBy.name || 'uma forma sem nome'}, de onde ela vem.`
                  : form.hidden
                    ? 'Só a staff vê. As formas que saem desta ficam ocultas junto.'
                    : 'Todos os jogadores veem depois que a espécie é publicada. Isso não garante que consigam a forma.'}
              </p>
              {leaks.length > 0 && (
                <InlineNotice tone="info">
                  O nome “{form.name}” aparece em{' '}
                  {new Intl.ListFormat('pt-BR').format(leaks)}, que os jogadores
                  leem. O texto não é escondido sozinho.
                </InlineNotice>
              )}
            </div>
          )}
          <AreaInput
            label="Notas da staff"
            path={`${path}.staffNotes`}
            value={form.staffNotes}
            onChange={(text) => set((f) => put(f, 'staffNotes', text))}
          />
          <p className={handles.smfFormsHint}>
            Nunca aparece para jogadores, nem depois de revelar. Bom lugar para
            dizer quem descobriu.
          </p>

          <div className={handles.smfGroup} data-path={`${path}.image`}>
            {ownership(
              'Imagem',
              form.image !== undefined,
              (own) =>
                set((f) =>
                  put(f, 'image', own ? f.image || inherited.image : undefined)
                ),
              // Without an earlier image there is nothing to inherit.
              !first && !!inherited.image
            )}
            <ImageField
              value={form.image ?? ''}
              subject={label}
              hint={
                !form.image && inherited.image
                  ? bestiary.byForm[form.id]?.image === inherited.image
                    ? 'A imagem vem do Bestiário. Envie outra para mudar.'
                    : `Igual a ${previous}. Envie outra para mudar.`
                  : 'Opcional.'
              }
              onUploadingChange={onUploading}
              onChange={(url) => set((f) => ({ ...f, image: url }))}
            />
            {!first && inherited.image && form.image === '' && (
              <p className={handles.smfFormsHint}>{BLANK_HINT}</p>
            )}
          </div>

          <MonsterRef
            path={`${path}.monster`}
            value={form.monster}
            bestiary={bestiary}
            onChange={(next) => set((f) => put(f, 'monster', next))}
          />

          {byField ? (
            <LeafSheet
              source={source}
              index={index}
              context={context}
              entries={entries}
              onChange={(change) =>
                set((f) => ({ ...f, sheet: change(f.sheet) }))
              }
            />
          ) : (
            (Object.keys(SHEET_GROUPS) as TSheetGroup[])
              .filter((group) => group !== 'entries' || entries)
              .map((group) => {
                const { label: title, keys } = SHEET_GROUPS[group];
                const own = first || isOwn(form.sheet, keys);
                return (
                  <div key={group} className={handles.smfGroup}>
                    {ownership(
                      title,
                      own,
                      (next) =>
                        onChange((d) =>
                          setGroupOwn(d, index, 'sheet', keys, next)
                        ),
                      !first
                    )}
                    {!first && hasBlank(form.sheet, keys) && (
                      <p className={handles.smfFormsHint} role="status">
                        {BLANK_HINT}
                      </p>
                    )}
                    {own ? (
                      <SheetFields
                        group={group}
                        sheet={form.sheet}
                        inherited={inherited.sheet}
                        path={`${path}.sheet`}
                        context={context}
                        onChange={(sheet) => set((f) => ({ ...f, sheet }))}
                      />
                    ) : (
                      <p className={handles.smfFormsHint}>
                        Igual a {previous}.
                      </p>
                    )}
                  </div>
                );
              })
          )}

          <div className={handles.smfGroup}>
            {ownership('Habilidades', true, () => {}, false)}
            {draft.powers.length ? (
              <div role="group" aria-label="Habilidades desta forma">
                {draft.powers.map((power, i) => (
                  <CheckboxInput
                    key={power.id}
                    label={power.name || 'Sem nome'}
                    checked={
                      !power.formIds?.length || power.formIds.includes(form.id)
                    }
                    onChange={(has) =>
                      onChange((d) => setPowerForm(d, i, form.id, has) ?? d)
                    }
                  />
                ))}
                <p className={handles.smfFormsHint}>
                  Toda habilidade fica em ao menos uma forma.
                </p>
              </div>
            ) : (
              <p className={handles.smfFormsHint}>
                Cadastre as habilidades na seção Habilidades e marque aqui quais
                esta forma tem.
              </p>
            )}
          </div>

          {usesOf(draft).includes('summon') && (
            <div className={handles.smfGroup} data-path={`${path}.summoning`}>
              {ownership('Invocação desta forma', true, () => {}, false)}
              {(Object.keys(SUMMONING_GROUPS) as TSummoningGroup[]).map(
                (group) => {
                  const { label: title, keys } = SUMMONING_GROUPS[group];
                  const own = isOwn(form.summoning, keys);
                  return (
                    <div key={group} className={handles.smfGroup}>
                      {ownership(title, own, (next) =>
                        onChange((d) =>
                          setGroupOwn(d, index, 'summoning', keys, next)
                        )
                      )}
                      {hasBlank(form.summoning, keys) && (
                        <p className={handles.smfFormsHint} role="status">
                          {BLANK_HINT}
                        </p>
                      )}
                      {own ? (
                        <SummoningFields
                          group={group}
                          value={form.summoning ?? {}}
                          path={`${path}.summoning`}
                          context={context}
                          onChange={(summoning) =>
                            set((f) => ({ ...f, summoning }))
                          }
                        />
                      ) : (
                        <p className={handles.smfFormsHint}>
                          Igual a {first ? 'espécie' : previous}.
                        </p>
                      )}
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default FormCard;
