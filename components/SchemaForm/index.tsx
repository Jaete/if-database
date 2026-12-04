'use client';

import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  fieldLabel,
  isVirtual,
  viewOf,
  visibleFields,
  widgetFor,
} from '@/lib/formSchema/eval';
import {
  planChange,
  revealMessage,
  type IFormStash,
} from '@/lib/formSchema/change';
import type {
  FormValue,
  IFormField,
  IFormSchema,
} from '@/lib/formSchema/types';
import { ChevronDownIcon } from '../Icons';
import {
  resolveWidget,
  type IWidgetProps,
  type WidgetComponent,
} from './registry';
import SchemaFormHandles from './handles';
import '@/styles/components/schemaForm.scss';

interface IProps {
  /** The object schema to draw (the block, or one item of its list). */
  schema: IFormSchema;
  /** Schema that holds the `$defs` `$ref` points to; defaults to `schema`. */
  root?: IFormSchema;
  /** The object being edited. */
  data: FormValue;
  /** Path of `data` in the edited content. */
  path: string;
  /** Identity of the form (a block id): the stash does not follow the layout. */
  scope: string;
  stash: IFormStash;
  /** One write at a content path; `undefined` removes the key. */
  onEdit: (path: string, value: unknown) => void;
  errorOf: (path: string) => string | null;
  /** How many errors live under a path: a folded field opens when it has any. */
  errorsUnder?: (path: string) => number;
  /** DOM id of the control of a content path. */
  idOf: (path: string) => string;
  /** Speaks something through the panel's live region. */
  announce?: (text: string) => void;
  suggestions?: IWidgetProps['suggestions'];
  /** Controls of this form only (they win over the registry). */
  widgets?: Readonly<Record<string, WidgetComponent>>;
  host?: unknown;
  /** The drawer is one column; the card puts short fields side by side. */
  layout?: 'card' | 'drawer';
}

interface IContext {
  root: IFormSchema;
  path: string;
  change: (keys: string[], value: unknown) => void;
  revealedAt: string | null;
  props: IProps;
}

const join = (...parts: string[]) => parts.filter(Boolean).join('.');

interface IFieldsProps {
  form: IContext;
  schema: IFormSchema;
  data: FormValue;
  /** Keys from the root of the form down to `data`. */
  keys: string[];
}

/** The visible fields of an object, with the revealed ones grouped. */
const Fields = ({ form, schema, data, keys }: IFieldsProps) => {
  const handles = useCssHandles(SchemaFormHandles);
  const fields = visibleFields(schema, data, form.root);
  const view = viewOf(form.root, schema, data);
  const nodes: ReactNode[] = [];

  for (let at = 0; at < fields.length; at += 1) {
    const field = fields[at];
    // Everything right after it that it (or a revealed field) reveals.
    const revealed: IFormField[] = [];
    while (
      at + 1 < fields.length &&
      fields[at + 1].trigger !== undefined &&
      (fields[at + 1].trigger === field.key ||
        revealed.some((other) => other.key === fields[at + 1].trigger))
    ) {
      revealed.push(fields[at + 1]);
      at += 1;
    }
    const contentPath = join(form.path, ...keys, field.key);
    const groupId = `${form.props.idOf(contentPath)}-group`;
    const entering = form.revealedAt === contentPath;

    nodes.push(
      <FieldCell
        key={field.key}
        form={form}
        field={field}
        data={data}
        view={view}
        keys={keys}
        controls={revealed.length > 0 ? groupId : undefined}
      />
    );
    if (revealed.length > 0) {
      nodes.push(
        <div
          key={`${field.key}-group`}
          id={groupId}
          className={`${handles.schemaFormGroup}${
            entering
              ? ` ${applyModifiers(handles.schemaFormGroup, 'enter')}`
              : ''
          }`}
        >
          <div className={handles.schemaFormFields}>
            {revealed.map((other) => (
              <FieldCell
                key={other.key}
                form={form}
                field={other}
                data={data}
                view={view}
                keys={keys}
              />
            ))}
          </div>
        </div>
      );
    }
  }
  return <div className={handles.schemaFormFields}>{nodes}</div>;
};

interface ICellProps {
  form: IContext;
  field: IFormField;
  data: FormValue;
  view: FormValue;
  keys: string[];
  controls?: string;
}

const FieldCell = ({ form, field, data, view, keys, controls }: ICellProps) => {
  const handles = useCssHandles(SchemaFormHandles);
  const { props } = form;
  const own = [...keys, field.key];
  const contentPath = join(form.path, ...own);
  const widget = widgetFor(field.schema, form.root);
  const label = fieldLabel(field);
  const half = field.schema['ui:options']?.half;
  const value = isVirtual(field.schema) ? view[field.key] : data[field.key];

  // A collapsed field opens when an error appears, then the user owns `open`.
  const hasError =
    props.errorOf(contentPath) !== null ||
    (props.errorsUnder?.(contentPath) ?? 0) > 0;
  const foldRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (hasError && foldRef.current) foldRef.current.open = true;
  }, [hasError]);

  let body: ReactNode = null;
  if (widget === 'object') {
    const bare = field.schema['ui:options']?.bare;
    body = (
      <fieldset className={handles.schemaFormFieldset}>
        <legend
          className={`${handles.schemaFormLegend}${
            bare ? ` ${applyModifiers(handles.schemaFormLegend, 'bare')}` : ''
          }`}
        >
          {label}
        </legend>
        <Fields
          form={form}
          schema={field.schema}
          data={(value ?? {}) as FormValue}
          keys={own}
        />
      </fieldset>
    );
  } else {
    const component = resolveWidget(widget, props.widgets);
    if (!component) return null;
    // `createElement`: the control comes from a registry, not from this module.
    body = createElement(component, {
      id: props.idOf(contentPath),
      path: contentPath,
      field,
      label,
      value,
      error: props.errorOf(contentPath),
      onChange: (next: unknown) => form.change(own, next),
      controls,
      data,
      root: form.root,
      suggestions: props.suggestions,
      errorOf: props.errorOf,
      idOf: props.idOf,
      host: props.host,
    });
  }

  if (field.schema['ui:collapsed']) {
    body = (
      <details ref={foldRef} className={handles.schemaFormFold}>
        <summary className={handles.schemaFormFoldSummary}>
          <span>
            <b>{label}</b>
            {field.schema.description && (
              <small className={handles.schemaFormFoldHint}>
                {field.schema.description}
              </small>
            )}
          </span>
          <ChevronDownIcon aria-hidden="true" />
        </summary>
        <div className={handles.schemaFormFoldBody}>{body}</div>
      </details>
    );
  }

  return (
    <div
      className={`${handles.schemaFormCell}${
        half ? ` ${applyModifiers(handles.schemaFormCell, 'half')}` : ''
      }`}
    >
      {body}
    </div>
  );
};

/**
 * A form drawn from a JSON Schema (see lib/formSchema): the controls come from
 * a registry of widgets, fields revealed by a condition appear after the
 * control that reveals them (announced, with `aria-controls`), and what a
 * condition hides is kept for when it comes back.
 */
const SchemaForm = (props: IProps) => {
  const handles = useCssHandles(SchemaFormHandles);
  const { schema, data, path, scope, stash, onEdit, announce } = props;
  const root = props.root ?? schema;
  // Content path of the control whose change just revealed a group.
  const [revealedAt, setRevealedAt] = useState<string | null>(null);

  const change = (keys: string[], value: unknown) => {
    const plan = planChange({
      schema,
      root,
      data,
      stash: stash.get(),
      scope,
      path: keys,
      value,
    });
    stash.set(plan.stash);
    for (const patch of plan.patches) {
      onEdit(join(path, ...patch.path), patch.value);
    }
    if (plan.revealed.length > 0) {
      setRevealedAt(join(path, ...keys));
      announce?.(revealMessage(plan.revealed));
    } else if (revealedAt !== null) {
      setRevealedAt(null);
    }
  };

  const form: IContext = { root, path, change, revealedAt, props };
  const layout = props.layout ?? 'card';

  return (
    <div
      className={`${handles.schemaForm} ${applyModifiers(handles.schemaForm, layout)}`}
    >
      <Fields form={form} schema={schema} data={data} keys={[]} />
    </div>
  );
};

export default SchemaForm;
