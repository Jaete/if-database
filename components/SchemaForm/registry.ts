import type { ComponentType } from 'react';
import type {
  FormValue,
  IFormField,
  IFormSchema,
} from '@/lib/formSchema/types';
import { DEFAULT_WIDGETS } from './widgets';

/** What every control of the form receives. */
export interface IWidgetProps {
  /** DOM id of the control. */
  id: string;
  /** Path of the value in the edited content (`rows.0.blocks.1.heading.title`). */
  path: string;
  field: IFormField;
  label: string;
  value: unknown;
  error: string | null;
  onChange: (value: unknown) => void;
  /** Id of the group of fields this control reveals, when it is on screen. */
  controls?: string;
  /** The object that owns the field (a control may read a sibling). */
  data: FormValue;
  root: IFormSchema;
  /** Anchors offered by link controls. */
  suggestions?: readonly (string | { value: string; label?: string })[];
  errorOf: (path: string) => string | null;
  idOf: (path: string) => string;
  /** Whatever the host of the form passed in: domain widgets read it. */
  host: unknown;
}

export type WidgetComponent = ComponentType<IWidgetProps>;

const registry: Record<string, WidgetComponent> = { ...DEFAULT_WIDGETS };

/** Adds (or replaces) a control by `ui:widget` name, for every form. */
export function registerWidget(name: string, component: WidgetComponent) {
  registry[name] = component;
}

/** A form's own controls win over the registry. */
export const resolveWidget = (
  name: string,
  extra?: Readonly<Record<string, WidgetComponent>>
): WidgetComponent | null => extra?.[name] ?? registry[name] ?? null;
