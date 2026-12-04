'use client';

import { clampNumber, listLimits } from '@/lib/formSchema/eval';
import type { IFormSchema } from '@/lib/formSchema/types';
import FocusRange from '../FocusRange';
import LinesField from '../LinesField';
import LinkField from '../LinkField';
import ReadOnlyField from '../ReadOnlyField';
import SegmentedField from '../SegmentedField';
import SelectField from '../SelectField';
import StepperField from '../StepperField';
import SwitchField from '../SwitchField';
import SymbolField from '../SymbolField';
import TextField from '../TextField';
import TonePicker from '../TonePicker';
import UploadImageField from '../UploadImageField';
import type { IWidgetProps, WidgetComponent } from './registry';

const IMAGE_FORMATS = 'PNG, JPG ou WEBP, até 10 MB. O app converte e reduz.';
const IMAGE_SHAPES = {
  portrait: 'Retrato 3:4.',
  landscape: 'Paisagem 16:9.',
  square: 'Quadrada 1:1.',
  wide: 'Paisagem larga 12:5.',
} as const;

const MAX_NUMBER = 1_000_000_000;

const str = (value: unknown) => (typeof value === 'string' ? value : '');
const options = (schema: IFormSchema) =>
  (schema.enum ?? []).map((value, index) => ({
    value: String(value),
    label: schema.enumNames?.[index] ?? String(value),
  }));

const TextWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const ui = field.schema['ui:options'];
  return (
    <TextField
      id={id}
      label={label}
      max={field.schema.maxLength}
      optional={!field.required}
      hint={ui?.hint ?? field.schema.description}
      placeholder={ui?.placeholder}
      value={str(value)}
      onChange={onChange}
      error={error}
    />
  );
};

const TextareaWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const ui = field.schema['ui:options'];
  return (
    <TextField
      id={id}
      label={label}
      multiline
      rows={ui?.rows}
      max={field.schema.maxLength}
      optional={!field.required}
      hint={ui?.hint ?? field.schema.description}
      value={str(value)}
      onChange={onChange}
      error={error}
    />
  );
};

const SymbolWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => (
  <SymbolField
    id={id}
    label={label}
    optional={!field.required}
    value={str(value)}
    onChange={onChange}
    error={error}
  />
);

const LinkWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
  suggestions,
}: IWidgetProps) => {
  const ui = field.schema['ui:options'];
  return (
    <LinkField
      id={id}
      label={label}
      optional={!field.required}
      nullable={ui?.nullable}
      suggestions={suggestions}
      value={ui?.nullable ? ((value as string | null) ?? null) : str(value)}
      onChange={onChange}
      error={error}
    />
  );
};

const ImageWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const aspect = field.schema['ui:options']?.aspect ?? 'landscape';
  return (
    <UploadImageField
      id={id}
      label={label}
      aspect={aspect}
      hint={`${IMAGE_SHAPES[aspect]} ${IMAGE_FORMATS}`}
      value={str(value)}
      onChange={onChange}
      error={error}
    />
  );
};

const ToneWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const auto = field.schema['ui:options']?.auto;
  return (
    <TonePicker
      id={id}
      label={label}
      allowAuto={auto}
      hint={auto ? 'Automático usa a cor do nome, como no avatar.' : undefined}
      value={str(value)}
      // "Automático" removes the key: the validator refuses an empty tone.
      onChange={(next) => onChange(next || undefined)}
      error={error}
    />
  );
};

const FocusWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
  data,
}: IWidgetProps) => {
  const imageKey = field.schema['ui:options']?.imageOf;
  return (
    <FocusRange
      id={id}
      label={label}
      value={typeof value === 'number' ? value : 50}
      image={imageKey ? str(data[imageKey]) : undefined}
      onChange={onChange}
      error={error}
    />
  );
};

const SelectWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const current = str(value);
  const all = options(field.schema);
  return (
    <SelectField
      id={id}
      label={label}
      optional={!field.required}
      value={current}
      options={
        all.some((option) => option.value === current)
          ? all
          : [{ value: current, label: current || 'Escolha' }, ...all]
      }
      onChange={onChange}
      error={error}
    />
  );
};

const SegmentedWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
  controls,
}: IWidgetProps) => (
  <SegmentedField
    id={id}
    label={label}
    optional={!field.required}
    hint={field.schema['ui:options']?.hint ?? field.schema.description}
    value={str(value)}
    options={options(field.schema)}
    controls={controls}
    onChange={onChange}
    error={error}
  />
);

const SwitchWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
  controls,
}: IWidgetProps) => (
  <SwitchField
    id={id}
    label={label}
    hint={field.schema.description}
    checked={value === true}
    onChange={onChange}
    controls={controls}
    error={error}
  />
);

const StepperWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => {
  const { minimum = 0, maximum = MAX_NUMBER } = field.schema;
  const current = typeof value === 'number' ? value : minimum;
  return (
    <StepperField
      id={id}
      label={label}
      min={minimum}
      max={maximum}
      value={clampNumber(field.schema, current)}
      hint={field.schema.description ?? `De ${minimum} a ${maximum}.`}
      onChange={onChange}
      error={error}
    />
  );
};

// Whole numbers typed as text (counters that can be large).
const NumberWidget = ({
  id,
  field,
  label,
  value,
  error,
  onChange,
}: IWidgetProps) => (
  <TextField
    id={id}
    label={label}
    inputMode="numeric"
    value={String(typeof value === 'number' ? value : 0)}
    onChange={(next) => {
      const digits = next.replace(/\D/g, '');
      onChange(
        Math.min(Number(digits || 0), field.schema.maximum ?? MAX_NUMBER)
      );
    }}
    error={error}
  />
);

const ReadOnlyWidget = ({ id, field, label, value }: IWidgetProps) => {
  const shown = value ?? field.schema.const;
  const named = options(field.schema).find(
    (option) => option.value === String(shown)
  );
  return (
    <ReadOnlyField
      id={id}
      label={label}
      value={named?.label ?? String(shown ?? '')}
      hint={field.schema.description}
    />
  );
};

const LinesWidget = ({
  id,
  path,
  field,
  label,
  value,
  error,
  onChange,
  errorOf,
}: IWidgetProps) => {
  const ui = field.schema['ui:options'];
  const { min, max } = listLimits(field.schema);
  const lineLabel = ui?.lineLabel ?? 'Item {n}';
  return (
    <LinesField
      id={id}
      label={label}
      values={Array.isArray(value) ? (value as string[]) : []}
      min={min}
      max={max}
      maxLength={field.schema.items?.maxLength ?? 0}
      addLabel={ui?.addLabel ?? 'Adicionar item'}
      lineLabel={(index) => lineLabel.replace('{n}', String(index + 1))}
      lineError={(index) => errorOf(`${path}.${index}`)}
      error={error}
      onChange={onChange}
    />
  );
};

// Stored, never drawn (e.g. a value the panel derives from another field).
const HiddenWidget = () => null;

export const DEFAULT_WIDGETS: Record<string, WidgetComponent> = {
  text: TextWidget,
  textarea: TextareaWidget,
  symbol: SymbolWidget,
  link: LinkWidget,
  image: ImageWidget,
  tone: ToneWidget,
  focus: FocusWidget,
  select: SelectWidget,
  segmented: SegmentedWidget,
  switch: SwitchWidget,
  stepper: StepperWidget,
  number: NumberWidget,
  readonly: ReadOnlyWidget,
  lines: LinesWidget,
  hidden: HiddenWidget,
};
