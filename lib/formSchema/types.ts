// A closed subset of JSON Schema (draft-07) that drives the panel's forms.
//
// Understood: type (string, integer, number, boolean, object, array), title,
// description, properties, required, enum / enumNames, const, default,
// minimum / maximum, minLength / maxLength, minItems / maxItems, readOnly,
// $ref / $defs, dependencies, if / then / else, oneOf (a variant choice when
// the variants pin the same property with `const`), ui:widget, ui:collapsed
// and ui:options (`ui:widget: 'hidden'` keeps a stored value out of sight). Any other keyword is ignored by the form and may be used
// only for validation.
//
// How a schema becomes a screen:
//   primitive            -> a control inline in the card
//   object               -> a labelled group inline
//   array of string      -> lines inline (minItems / maxItems)
//   array of object      -> a list of cards; each object opens in the drawer
//   enum                 -> segmented (up to 3 options) or select (4 or more)
//   dependencies, if/then/else, oneOf -> fields revealed by a control

export type FormSchemaType =
  'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array';

/** Extra hints that do not exist in JSON Schema, kept under one keyword. */
export interface IFormUiOptions {
  /** Short help under the control. */
  hint?: string;
  placeholder?: string;
  /** Rows of a textarea. */
  rows?: number;
  /** Shape of an image upload. */
  aspect?: 'portrait' | 'landscape' | 'square' | 'wide';
  /** Sibling property holding the image a `focus` control frames. */
  imageOf?: string;
  /** Allow "Automático" (empty) in a `tone` control. */
  auto?: boolean;
  /** A `link` control may be "ainda não cadastrado" (null). */
  nullable?: boolean;
  /** Takes half of the row in the card (the drawer is one column). */
  half?: boolean;
  /** Hides the visible legend of an object (it stays for screen readers). */
  bare?: boolean;
  /**
   * A boolean that is not stored: true while the named sibling string is not
   * empty. Turning it off empties the sibling (its text goes to the stash),
   * turning it on brings the text back (or the sibling's `default`).
   */
  presenceOf?: string;
  /**
   * What happens to the stored value when a conditional field stops being
   * visible: removed (default), emptied, or left as it is.
   */
  whenHidden?: 'omit' | 'empty' | 'keep';
  /** Nouns of a list of cards ("Adicionar aventura", "N / 20"). */
  noun?: { one: string; many: string; feminine?: boolean };
  /** Accessible name of a line of a `lines` control; `{n}` is the position. */
  lineLabel?: string;
  addLabel?: string;
}

export interface IFormSchema {
  $ref?: string;
  $defs?: Record<string, IFormSchema>;
  type?: FormSchemaType;
  title?: string;
  description?: string;
  properties?: Record<string, IFormSchema>;
  required?: readonly string[];
  enum?: readonly (string | number)[];
  enumNames?: readonly string[];
  const?: unknown;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  readOnly?: boolean;
  items?: IFormSchema;
  dependencies?: Record<string, readonly string[] | IFormSchema>;
  if?: IFormSchema;
  then?: IFormSchema;
  else?: IFormSchema;
  oneOf?: readonly IFormSchema[];
  'ui:widget'?: string;
  'ui:collapsed'?: boolean;
  'ui:options'?: IFormUiOptions;
}

/** One property of an object, as the form shows it right now. */
export interface IFormField {
  key: string;
  /** The property's schema with `$ref` resolved. */
  schema: IFormSchema;
  required: boolean;
  /**
   * The key of the control that reveals this field (a dependency, an `if`, the
   * variant choice). Absent for fields that are always there.
   */
  trigger?: string;
}

/** An object's fields in display order: revealed ones right after their trigger. */
export type FormValue = Record<string, unknown>;
