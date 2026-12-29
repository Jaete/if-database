'use client';

import type { ISummon, ISummonForm } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IInvokerContext } from '@/lib/summon/formula';
import ImageField from '../../../ImageField';
import InlineNotice from '../../../InlineNotice';
import Segmented from '../../../Segmented';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  TrashIcon,
} from '../../../Icons';
import SummonPortraitIcon from '../../../Icons/SummonPortraitIcon';
import AreaInput from '../../AreaInput';
import CheckboxInput from '../../CheckboxInput';
import { contextOf } from '../../creatureContext';
import {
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
import NumberInput from '../../NumberInput';
import SheetFields from '../../SheetFields';
import SummoningFields from '../../SummoningFields';
import TextInput from '../../TextInput';
import FormCardHandles from './handles';

interface IProps {
  draft: ISummon;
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
  const inherited = inheritedBy(draft, index);
  const image = form.image || inherited.image;
  const label = form.name || 'Forma sem nome';
  const path = `forms[${index}]`;
  const previous = draft.forms[index - 1]?.name || 'forma anterior';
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
  const summary = [
    form.level ? `Nível ${form.level}. ` : '',
    first
      ? 'Define todos os valores'
      : owned.length
        ? `Muda: ${owned.join(', ')}`
        : 'Herda tudo da anterior',
  ].join('');

  const context = open ? contextOf(draft, form.id, invoker) : { invoker };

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
    <div className={handles.smfCard} data-path={path}>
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
        </button>
        <span className={handles.smfTools}>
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

      {open && (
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
          <AreaInput
            label="Texto desta forma"
            path={`${path}.description`}
            value={form.description}
            onChange={(text) => set((f) => put(f, 'description', text))}
          />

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
                  ? `Igual a ${previous}. Envie outra para mudar.`
                  : 'Opcional.'
              }
              onUploadingChange={onUploading}
              onChange={(url) => set((f) => ({ ...f, image: url }))}
            />
            {!first && inherited.image && form.image === '' && (
              <p className={handles.smfFormsHint}>{BLANK_HINT}</p>
            )}
          </div>

          {(Object.keys(SHEET_GROUPS) as TSheetGroup[]).map((group) => {
            const { label: title, keys } = SHEET_GROUPS[group];
            const own = first || isOwn(form.sheet, keys);
            return (
              <div key={group} className={handles.smfGroup}>
                {ownership(
                  title,
                  own,
                  (next) =>
                    onChange((d) => setGroupOwn(d, index, 'sheet', keys, next)),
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
                  <p className={handles.smfFormsHint}>Igual a {previous}.</p>
                )}
              </div>
            );
          })}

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
        </div>
      )}
    </div>
  );
};

export default FormCard;
