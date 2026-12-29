import type { ISummon } from '../../db/summons/summon';
import type {
  IFormulaContext,
  IInvokerContext,
} from '../../lib/summon/formula';
import { resolveSummon } from '../../lib/summon/resolve';
import { asSaved } from './draft';

/** The creature of a form, for the formulas that read it. */
export const contextOf = (
  draft: ISummon,
  formId: string | undefined,
  invoker: IInvokerContext
): IFormulaContext => {
  const resolved = resolveSummon(asSaved(draft), formId, invoker);
  const creature: NonNullable<IFormulaContext['creature']> = {};
  for (const [key, stat] of Object.entries(resolved?.stats ?? {})) {
    if (stat.score.state === 'number') {
      creature[key as keyof typeof creature] = stat.score.value;
    }
  }
  return { invoker, creature };
};
