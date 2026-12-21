import type { IRaceProfile } from '@/db/races/race.d';

/** Os traços de ficha, na ordem em que a raça e a sub-raça os mostram. */
export const TRAIT_FIELDS = [
  { name: 'abilityScoreIncrease', label: 'Incremento de atributo' },
  { name: 'age', label: 'Idade' },
  { name: 'alignment', label: 'Tendência' },
  { name: 'size', label: 'Tamanho' },
  { name: 'speed', label: 'Deslocamento' },
  { name: 'languages', label: 'Idiomas' },
] as const satisfies readonly { name: keyof IRaceProfile; label: string }[];

/**
 * Os traços mais as correções da staff para a criação de ficha: o leitor de
 * texto (lib/raceRules.ts) é uma aproximação, e estes campos valem no lugar dele.
 * Ficam só nos editores, nunca na ficha da raça exibida.
 */
export const EDITOR_TRAIT_FIELDS = [
  ...TRAIT_FIELDS,
  {
    name: 'abilityBonusOverride',
    label: 'Correção do incremento (criação de ficha)',
    placeholder: 'ex.: CON+2, FOR+1 · LIVRE+1 = à escolha · NENHUM',
  },
  {
    name: 'creationGrants',
    label: 'Concede na criação (perícias, talentos, idiomas, versátil)',
    placeholder:
      'ex.: pericias:1=Variedade Genética, talentos:1=Talentosos, idiomas:1, versatil:1=Versatilidade Adaptativa',
  },
  {
    name: 'languagesOverride',
    label: 'Correção dos idiomas (criação de ficha)',
    placeholder: 'ex.: Comum, Anão',
  },
] as const satisfies readonly {
  name: keyof IRaceProfile;
  label: string;
  placeholder?: string;
}[];

/** A crônica: três blocos de texto corrido. */
export const LORE_FIELDS = [
  { name: 'history', label: 'História' },
  { name: 'behavior', label: 'Comportamento' },
  { name: 'physical', label: 'Características físicas' },
] as const satisfies readonly { name: keyof IRaceProfile; label: string }[];

export const RULE_KINDS = {
  dominantBlood: 'Sangue forte · escolher a raça dominante',
  hybridHeritage: 'Herança Híbrida · escolher habilidades',
} as const;

export const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

/** Corta num limite de caracteres sem partir palavra. */
export const clip = (text: string, limit: number) =>
  text.length > limit
    ? `${text.slice(0, text.lastIndexOf(' ', limit - 2))}…`
    : text;

/** Parágrafos: uma linha em branco separa. */
export const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** Giro de matiz da arte emprestada, por posição, para as sub-raças se distinguirem. */
export const BORROW_HUES = [0, 35, -35, 70, -70, 110] as const;

export const borrowHue = (index: number) =>
  BORROW_HUES[Math.max(0, index) % BORROW_HUES.length];

/** Quantos traços de ficha a sub-raça sobrescreve. */
export const ownTraitCount = (profile: IRaceProfile) =>
  TRAIT_FIELDS.filter(({ name }) => profile[name]).length;

/** Campos curtos do quadro "Informações gerais" (a raça 2.0 os lê tipados). */
export const INFO_TEXT_FIELDS = [
  'rarity',
  'exclusiveOf',
  'epithet',
  'aka',
  'size',
  'height',
  'maturity',
  'longevity',
  'speed',
] as const satisfies readonly (keyof IRaceProfile)[];

/** Traços de ficha e correções da criação que o quadro não mostra tipados. */
export const INFO_SHEET_FIELDS = EDITOR_TRAIT_FIELDS.filter(
  ({ name }) => name !== 'size' && name !== 'speed'
);

export type InfoTextName =
  | (typeof INFO_TEXT_FIELDS)[number]
  | (typeof INFO_SHEET_FIELDS)[number]['name'];

/** O formulário de "Informações gerais": tudo em texto, vazio = campo ausente. */
export interface IInfoForm {
  access: '' | NonNullable<IRaceProfile['access']>;
  text: Record<InfoTextName, string>;
  facts: { label: string; value: string }[];
  sex: '' | 'M' | 'F';
  sexNote: string;
}

/**
 * Traduz o formulário para o perfil: o que ficou vazio vai em `unset` (campo
 * apagado, não string vazia: um `access` vazio quebraria o enum do schema).
 */
export function splitInfoForm(form: IInfoForm) {
  const set: Record<string, unknown> = {};
  const unset: (keyof IRaceProfile)[] = [];
  const put = (name: keyof IRaceProfile, value: unknown, present: boolean) => {
    if (present) set[name] = value;
    else unset.push(name);
  };

  put('access', form.access, form.access !== '');
  for (const [name, raw] of Object.entries(form.text)) {
    const value = raw.trim();
    // "Exclusivo de" só vale com o acesso exclusivo.
    const skip = name === 'exclusiveOf' && form.access !== 'exclusivo';
    put(name as keyof IRaceProfile, value, value !== '' && !skip);
  }
  const facts = form.facts
    .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
    .filter((f) => f.label && f.value);
  put('facts', facts, facts.length > 0);
  put(
    'availability',
    {
      sex: form.sex,
      ...(form.sexNote.trim() ? { note: form.sexNote.trim() } : {}),
    },
    form.sex !== ''
  );
  return { set: set as Partial<IRaceProfile>, unset };
}
