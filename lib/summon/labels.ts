/** pt-BR names of the stages and branches of a form. Pure. */
import type {
  ISummonForm,
  TFormStage,
  TFormVariant,
  TUse,
} from '../../db/summons/summon';

/** One use of a species, inside a sentence. */
export const USE_NAMES: Record<TUse, string> = {
  summon: 'invocação',
  animal: 'animal',
};

export const STAGE_LABELS: Record<TFormStage, string> = {
  baby: 'Bebê',
  adolescent: 'Adolescente',
  adult: 'Adulto',
};

export const VARIANT_LABELS: Record<TFormVariant, string> = {
  mutation: 'Mutação',
  alternative: 'Forma alternativa',
};

export const kindOf = (form: Pick<ISummonForm, 'stage' | 'variant'>) =>
  form.variant
    ? VARIANT_LABELS[form.variant]
    : form.stage
      ? STAGE_LABELS[form.stage]
      : '';
