import type { IPublicPlayer } from '@/db/players/publicFields';
import { castingNumbersOf } from '@/lib/classRules/casting';
import type { IBonus, ISkill } from '@/db/creatures/creatures';
import type {
  IArchetypeBranch,
  ICitizenTalent,
  IStatDetail,
  ITalentMilestone,
  ITalentSlots,
} from '@/db/citizens/citizen';
import { attributeKeyOf, modifierOf } from '@/lib/stats';
import type { AttributeKey } from '@/lib/stats';
import type { ItemSlot } from '@/db/items/item.d';
import { SHEET_SLOTS, copyLabel, readSlot } from '@/lib/sheetItems';

export const DASH = '—';

// ── Attributes ──────────────────────────────────────────────

// Alias do tipo de lib/stats, que é onde o mapeamento nome → atributo mora
// agora que o servidor também precisa dele.
export type AttrKey = AttributeKey;

export const ATTRIBUTES: readonly {
  key: AttrKey;
  abbr: string;
  label: string;
}[] = [
  { key: 'str', abbr: 'FOR', label: 'Força' },
  { key: 'dex', abbr: 'DES', label: 'Destreza' },
  { key: 'con', abbr: 'CON', label: 'Constituição' },
  { key: 'int', abbr: 'INT', label: 'Inteligência' },
  { key: 'wis', abbr: 'SAB', label: 'Sabedoria' },
  { key: 'cha', abbr: 'CAR', label: 'Carisma' },
];

/**
 * The identity rows, as the canonical list rather than as whatever happens to
 * be filled in. Read-only rendering filters the blanks out; edit mode needs the
 * full list, or a field that is empty today could never be filled from here.
 */
export const IDENTITY_FIELDS: readonly { path: string; label: string }[] = [
  { path: 'age', label: 'Idade' },
  { path: 'height', label: 'Altura' },
  { path: 'size', label: 'Tamanho' },
  { path: 'gender', label: 'Gênero' },
  { path: 'race', label: 'Raça' },
  { path: 'type', label: 'Tipo' },
  { path: 'class', label: 'Classe' },
  { path: 'alignment', label: 'Alinhamento' },
  { path: 'family', label: 'Família' },
  { path: 'clan', label: 'Clã' },
  { path: 'kingdom', label: 'Reino' },
  { path: 'deity', label: 'Adoração' },
];

/** Same idea for the senses, which render as formatted tags when read-only. */
export const SENSE_FIELDS: readonly {
  path: string;
  label: string;
  meters: boolean;
}[] = [
  { path: 'senses.darkvision', label: 'Visão no escuro', meters: true },
  { path: 'senses.blindsight', label: 'Visão às cegas', meters: true },
  { path: 'senses.tremorsense', label: 'Sentido sísmico', meters: true },
  { path: 'senses.truesight', label: 'Visão verdadeira', meters: true },
  {
    path: 'senses.passivePerception',
    label: 'Percepção passiva',
    meters: false,
  },
];

// Skills are fixed by the system, grouped by the attribute that governs them.
export const SKILL_GROUPS: readonly { attr: AttrKey; skills: string[] }[] = [
  { attr: 'str', skills: ['Atletismo'] },
  { attr: 'dex', skills: ['Acrobacia', 'Furtividade', 'Prestidigitação'] },
  {
    attr: 'int',
    skills: ['Arcanismo', 'História', 'Investigação', 'Natureza', 'Religião'],
  },
  {
    attr: 'wis',
    skills: [
      'Intuição',
      'Medicina',
      'Percepção',
      'Sobrevivência',
      'Lidar com Animais',
    ],
  },
  {
    attr: 'cha',
    skills: ['Atuação', 'Enganação', 'Intimidação', 'Persuasão'],
  },
];

// Os 8 espaços na ordem do boneco; a lista vive em lib/sheetItems.ts, que o
// servidor também usa.
export const EQUIPMENT_SLOTS = SHEET_SLOTS;

export type SlotKey = ItemSlot;

// ── Text helpers ────────────────────────────────────────────

export const formatNumber = (n: number) => n.toLocaleString('pt-BR');

export const formatMeters = (m: number) => `${String(m).replace('.', ',')} m`;

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Trims a string list and drops blanks and lone dashes ("—" placeholders). */
export const cleanList = (list?: unknown): string[] =>
  Array.isArray(list)
    ? list
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter((v) => v && v !== '—' && v !== '-')
    : [];

export const splitLines = (text?: string): string[] =>
  (text ?? '')
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

export const splitBackpack = (text?: string): string[] =>
  (text ?? '')
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter(Boolean);

export const isHttpUrl = (value?: string): value is string => {
  if (!value) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
};

export const formatDate = (value?: string | Date): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

// ── Data readers ────────────────────────────────────────────

export interface IAttrView {
  modifier: number;
  total?: number;
  base?: number;
  raceBonus?: number;
  classBonus?: number;
  evolutionBonus?: number;
  // True when only the flat `stats` score exists (no Valor/Raça/Classe split).
  flat: boolean;
}

/** Attribute data from `playerStats`, falling back to the flat `stats`. */
export const readAttribute = (
  player: IPublicPlayer,
  key: AttrKey
): IAttrView | null => {
  const detail: IStatDetail | undefined = player.playerStats?.[key];
  if (detail && typeof detail.modifier === 'number') {
    return { ...detail, flat: false };
  }
  const flat = Number(player.stats?.[key]);
  if (player.stats?.[key] !== undefined && Number.isFinite(flat)) {
    return { modifier: modifierOf(flat), total: flat, flat: true };
  }
  return null;
};

export const attrFromName = attributeKeyOf;

export const sameName = (a?: string, b?: string) =>
  !!a && !!b && normalize(a) === normalize(b);

export interface IItemView {
  name: string;
  description?: string;
}

/** O nome e o texto de um espaço: cópia do catálogo, texto antigo ou nada. */
export const readItem = (raw: unknown): IItemView | null => {
  const read = readSlot(raw);
  if (read.kind === 'copy') {
    return {
      name: copyLabel(read.copy),
      description: read.copy.snapshot.description ?? undefined,
    };
  }
  if (read.kind === 'legacy') {
    return { name: read.name, description: read.description };
  }
  return null;
};

export const hasSpellcasting = (player: IPublicPlayer): boolean =>
  !!player.playerSpellcasting &&
  typeof player.playerSpellcasting === 'object' &&
  Object.keys(player.playerSpellcasting).length > 0;

// ── Bônus de perícia ────────────────────────────────────────

/**
 * Parcelas de bônus de uma perícia.
 *
 * Documentos anteriores ao detalhamento guardam só o total em `bonus`, sem
 * origem; eles viram uma parcela única, para a exibição ser a mesma nos dois
 * casos. Um total zerado não vira parcela nenhuma.
 */
export const readBonuses = (entry?: ISkill): IBonus[] => {
  const detailed = Array.isArray(entry?.bonuses) ? entry.bonuses : [];
  if (detailed.length > 0) {
    return detailed.filter((b) => Number.isFinite(b?.value));
  }
  const total = entry?.bonus ?? 0;
  return total ? [{ value: total }] : [];
};

/** `bonus` é sempre a soma de `bonuses` — é o que o app inteiro já lê. */
export const sumBonuses = (bonuses: IBonus[]): number =>
  bonuses.reduce((total, b) => total + (Number(b.value) || 0), 0);

// ── Magias ──────────────────────────────────────────────────

// A lista de campos mora em db/l10n/spells porque o formulário completo do app
// edita exatamente os mesmos; reexportada aqui para os painéis não precisarem
// conhecer os dois caminhos.
export { SPELL_FIELDS, hasSpellDetail } from '@/db/l10n/spells';

// ── Menu ────────────────────────────────────────────────────

export type ScreenId =
  | 'status'
  | 'pericias'
  | 'habilidades'
  | 'tecnicas'
  | 'arquetipo'
  | 'talentos'
  | 'magias'
  | 'equipamento'
  | 'profissoes'
  | 'cronica';

export interface IMenuItem {
  id: ScreenId;
  label: string;
  desc: string;
  meta: string;
  disabled: boolean;
  /** O que a linha de dicas diz ao tentar abrir uma tela desabilitada. */
  disabledReason?: string;
}

const abilityLists = (player: IPublicPlayer) =>
  [
    player.abilities,
    player.traits,
    player.actions,
    player.bonusActions,
    player.reactions,
    player.legendaryActions,
  ].flatMap((list) => (Array.isArray(list) ? list.filter((a) => a?.name) : []));

export const countAbilities = (player: IPublicPlayer): number =>
  abilityLists(player).length;

/** What the class and archetype resolvers put into the lists. */
const countClassGiven = (player: IPublicPlayer): number =>
  abilityLists(player).filter((a) => {
    const source = (a as { source?: string }).source;
    return source === 'class' || source === 'archetype';
  }).length;

/**
 * O arquétipo da ficha, quando ele já é escolha de verdade.
 *
 * `pickLevel` só vem resolvido quando a classe ligada TEM arquétipo na tabela
 * (ver services/classArchetypes.service.ts); comparar com o nível é o que
 * separa um necromante de nível 6, que já escolheu, de um druida de nível 1,
 * que só escolhe no 3. Até lá não há tela: oferecer um menu que não leva a
 * decisão nenhuma é pior que não oferecer.
 */
export const readArchetype = (player: IPublicPlayer) => {
  const archetype = player.archetype;
  const pickLevel = Number(archetype?.pickLevel);
  if (!Number.isFinite(pickLevel) || pickLevel < 1) return null;
  if ((player.level ?? 0) < pickLevel) return null;
  return {
    name: archetype?.name ?? '',
    chosen: archetype?.features?.length ?? 0,
    slots: archetype?.featureSlots ?? 0,
  };
};

// ── Talentos ────────────────────────────────────────────────

/** "Talentos de Combate" → "Combate": a categoria do fórum sem o prefixo. */
export const shortCategory = (category?: string): string =>
  (category ?? '')
    .replace(/^Talentos?\s+(?:de\s+|da\s+|do\s+)?/i, '')
    .replace(/^./, (c) => c.toUpperCase());

export { requiredLevel } from '@/lib/talentPrerequisite';

/** Uma vaga de talento da tabela da classe, com o talento que a ocupa. */
export interface ITalentNode {
  level: number;
  /**
   * `class`: vaga que a classe concede só para talento dela. `branch`: vaga
   * "Habilidade de Arquétipo ou Talento", cujo uso a staff grava.
   */
  kind: 'general' | 'class' | 'branch';
  /** Só em `branch`: `class` aceita apenas talento da classe. */
  scope?: 'any' | 'class';
  /**
   * `attribute`: o marco geral foi gasto em atributos, não é vaga livre.
   * `archetype`: o ramo foi para habilidade de arquétipo. `undecided`: ramo
   * sem registro, que não abre vaga de talento nem de arquétipo.
   */
  state: 'used' | 'open' | 'future' | 'attribute' | 'archetype' | 'undecided';
  talent?: ICitizenTalent;
}

export interface ITalentProgress {
  nodes: ITalentNode[];
  /** Vagas já alcançadas (as dos dois tipos). */
  reached: number;
  reachedGeneral: number;
  reachedClass: number;
  /** Marcos gerais já gastos em atributos. */
  attributeCount: number;
  taken: number;
  /** Talentos escolhidos numa lista de classe: contam como escolhidos, sem vaga. */
  listed: number;
  /** Mais talentos do que marcos: bônus de classe, decisão do mestre. */
  over: boolean;
}

const KIND_RANK = { general: 0, class: 1, branch: 2 } as const;

/**
 * Os marcos da classe e o que ocupa cada um.
 *
 * A contagem só informa, e a ficha não sabe se um marco foi para atributos, por
 * isso nada aqui bloqueia. Cada talento procura uma vaga do seu próprio nível:
 * o de classe prefere a vaga só-de-classe e cai na geral; o geral só ocupa
 * vaga geral. A vaga "arquétipo ou talento" é a última opção de ambos, e a de
 * escopo `class` só aceita talento da classe. Um talento tomado fora de
 * qualquer marco aparece só na lista.
 */
export const talentProgress = (
  slots: ITalentSlots | undefined,
  talents: ICitizenTalent[],
  level: number,
  milestones: ITalentMilestone[] = [],
  branches: IArchetypeBranch[] = []
): ITalentProgress => {
  const nodes: ITalentNode[] = [
    ...(slots?.general ?? []).map((l) => ({
      level: l,
      kind: 'general' as const,
    })),
    ...(slots?.classOnly ?? []).map((l) => ({
      level: l,
      kind: 'class' as const,
    })),
    ...(slots?.branch ?? []).map((b) => ({
      level: b.level,
      kind: 'branch' as const,
      scope: b.scope,
    })),
  ]
    .sort((a, b) => a.level - b.level || KIND_RANK[a.kind] - KIND_RANK[b.kind])
    .map((slot): ITalentNode => {
      const reachedLevel = slot.level <= level;
      if (slot.kind !== 'branch') {
        return { ...slot, state: reachedLevel ? 'open' : 'future' };
      }
      const use = branches.find((b) => b.level === slot.level)?.use;
      if (!reachedLevel) return { ...slot, state: 'future' };
      return {
        ...slot,
        state:
          use === 'archetype'
            ? 'archetype'
            : use === 'talent'
              ? 'open'
              : 'undecided',
      };
    });

  // Talento racial (concedido na criação) e talento de lista não ocupam vaga
  // de marco, de classe nem de ramo.
  const own = talents.filter((t) => !t.source);
  const byLevel = [...own].sort((a, b) => a.level - b.level);
  for (const talent of byLevel) {
    const wanted: ITalentNode['kind'][] =
      talent.scope === 'class'
        ? ['class', 'general', 'branch']
        : ['general', 'branch'];
    for (const kind of wanted) {
      const node = nodes.find(
        (n) =>
          !n.talent &&
          n.kind === kind &&
          n.level === talent.level &&
          n.state !== 'archetype' &&
          (kind !== 'branch' || n.scope !== 'class' || talent.scope === 'class')
      );
      if (node) {
        node.talent = talent;
        node.state = 'used';
        break;
      }
    }
  }

  // Um marco geral gasto em atributos deixa de ser vaga livre. Um talento já
  // tomado no nível vence o registro: o que está na ficha é o que aconteceu.
  for (const node of nodes) {
    if (node.kind !== 'general' || node.talent) continue;
    const spent = milestones.find((m) => m.level === node.level);
    if (spent?.use === 'attribute') node.state = 'attribute';
  }

  const upTo = nodes.filter(
    (n) =>
      n.level <= level &&
      n.state !== 'attribute' &&
      n.state !== 'archetype' &&
      n.state !== 'undecided'
  );
  const taken = own.length;
  return {
    nodes,
    reached: upTo.length,
    reachedGeneral: upTo.filter(
      (n) =>
        n.kind === 'general' || (n.kind === 'branch' && n.scope !== 'class')
    ).length,
    attributeCount: nodes.filter(
      (n) => n.level <= level && n.state === 'attribute'
    ).length,
    reachedClass: upTo.filter(
      (n) => n.kind === 'class' || (n.kind === 'branch' && n.scope === 'class')
    ).length,
    taken,
    listed: talents.filter((t) => t.source === 'list').length,
    over: taken > upTo.length,
  };
};

export const readProfessions = (player: IPublicPlayer) =>
  Array.isArray(player.professions)
    ? player.professions.filter((p) => p?.name)
    : [];

export const countEquipped = (player: IPublicPlayer): number =>
  EQUIPMENT_SLOTS.filter((s) => readItem(player.equipment?.[s.key])).length;

const kitSpellDC = (player: IPublicPlayer) => {
  const casting = player.classSheet?.archetype?.casting;
  return (
    casting &&
    castingNumbersOf(
      casting,
      player.playerSpellcasting,
      (key) => player.playerStats?.[key]?.modifier
    ).dc
  );
};

/**
 * `editable` destrava "Magias" para quem ainda não conjura: sem isso, um
 * personagem que acabou de virar conjurador nunca alcançaria a tela onde se
 * preenche a conjuração.
 */
export const buildMenu = (
  player: IPublicPlayer,
  editable = false
): IMenuItem[] => {
  const caster = hasSpellcasting(player);
  // Skills the archetype grants count too, stored as proficient or not.
  const proficient = new Set([
    ...(player.proficiencies?.skills ?? [])
      .filter((s) => s.proficient)
      .map((s) => s.name),
    ...(player.classSheet?.proficiencies ?? []).flatMap((g) => {
      const entry = player.proficiencies?.skills?.find(
        (s) => s.name === g.skill
      );
      return g.skill && !entry?.staffOverride ? [g.skill] : [];
    }),
  ]).size;
  // Class 2.0: its abilities come from `classSheet`; the lists keep the rest.
  const kit = player.classSheet;
  const casting = kit?.archetype?.casting;
  const abilities = kit
    ? kit.abilities.length + countAbilities(player) - countClassGiven(player)
    : countAbilities(player);
  const professions = readProfessions(player).length;
  const archetype = readArchetype(player);
  const talents = talentProgress(
    player.talentSlots,
    player.talents ?? [],
    player.level ?? 0,
    player.talentMilestones ?? [],
    player.archetypeOrTalent ?? []
  );
  const talentsHidden =
    !editable &&
    talents.reached === 0 &&
    talents.taken === 0 &&
    (player.grantedTalents?.length ?? 0) === 0;

  return [
    {
      id: 'status',
      label: 'Status',
      desc: 'Identidade, atributos e defesas',
      meta: player.race?.split(' ')[0] ?? '',
      disabled: false,
    },
    {
      id: 'pericias',
      label: 'Perícias',
      desc: 'Testes, perícias e proficiências',
      meta: `${proficient} prof.`,
      disabled: false,
    },
    {
      id: 'habilidades',
      label: 'Habilidades',
      desc: !kit
        ? 'Características, ações e reações'
        : kit.stances.length
          ? 'Posturas e maestria'
          : 'Habilidades da classe',
      meta: String(abilities),
      disabled: false,
    },
    kit && {
      id: 'tecnicas' as const,
      label: 'Técnicas',
      desc: 'Vagas de técnica',
      meta: `${kit.slots.filter((s) => s.state !== 'empty').length} de ${kit.slots.length}`,
      disabled: false,
    },
    // Entra entre Habilidades e Magias, e só para quem já alcançou o nível de
    // escolha da classe. `filter(Boolean)` lá embaixo tira o buraco.
    // A class 2.0 always has the screen: the choice may be deferred.
    kit
      ? {
          id: 'arquetipo' as const,
          label: 'Arquétipo',
          desc: kit.archetype?.name ?? 'Sem arquétipo',
          meta: '',
          disabled: false,
        }
      : archetype && {
          id: 'arquetipo' as const,
          label: 'Arquétipo',
          desc: archetype.name || 'Escolha o arquétipo da classe',
          meta: `${archetype.chosen}/${archetype.slots}`,
          disabled: false,
        },
    // Como o Arquétipo: some (em vez de aparecer riscado) para quem só lê uma
    // ficha que ainda não alcançou marco nenhum e não tem talento.
    !talentsHidden && {
      id: 'talentos' as const,
      label: 'Talentos',
      desc: talents.taken
        ? 'Gerais e da classe'
        : 'Escolhidos nos marcos da classe',
      meta: `${talents.taken}/${talents.reached}`,
      disabled: false,
    },
    casting
      ? {
          id: 'magias' as const,
          label: 'Magias',
          desc:
            casting.only === 'protection'
              ? 'De Proteção, por círculo'
              : 'Magias conhecidas, por círculo',
          meta: `CD ${kitSpellDC(player) ?? DASH}`,
          disabled: false,
        }
      : {
          id: 'magias' as const,
          label: 'Magias',
          desc: caster
            ? 'Espaços por círculo e magias preparadas'
            : 'Sem conjuração',
          meta: caster
            ? `CD ${player.playerSpellcasting?.saveDC ?? DASH}`
            : DASH,
          disabled: !caster && !editable,
        },
    {
      id: 'equipamento',
      label: 'Equipamento',
      desc: 'Itens equipados, inventário e gil',
      meta: `${countEquipped(player)}/${EQUIPMENT_SLOTS.length}`,
      disabled: false,
    },
    {
      id: 'profissoes',
      label: 'Profissões',
      desc: 'Ofícios e especializações',
      meta: String(professions),
      disabled: false,
    },
    {
      id: 'cronica',
      label: 'Crônica',
      desc: 'Aparência, história e registro',
      meta: '',
      disabled: false,
    },
  ].filter(Boolean) as IMenuItem[];
};

export const tabId = (uid: string, id: ScreenId) => `${uid}-tab-${id}`;

// ── Resumo das alterações ───────────────────────────────────

/** Nome de quem mudou, por prefixo do caminho do rascunho, na ordem da ficha. */
const CHANGE_LABELS: readonly [prefix: string, label: string][] = [
  ['classPicks', 'Técnicas e escolhas'],
  ['originCity', 'Origem'],
  ['crossEvolution', 'Evolução'],
  ['sex', 'Sexo'],
  ['classId', 'Classe'],
  ['class', 'Classe'],
  ['raceId', 'Raça'],
  ['raceChoice', 'Raça'],
  ['race', 'Raça'],
  ['staffSpeed', 'Deslocamento'],
  ['archetype', 'Arquétipo'],
  ['talents', 'Talentos'],
  ['talentMilestones', 'Talentos'],
  ['archetypeOrTalent', 'Talentos'],
  ['playerSpellcasting.spellRefs', 'Magias'],
  ['abilities', 'Habilidades'],
  ['equipment.inventory', 'Inventário'],
  ['equipment.backpack', 'Anotações'],
  ['equipment', 'Equipamento'],
  ['professions', 'Profissões'],
  ['stats', 'Atributos'],
  ['playerStats', 'Atributos'],
  ['combat', 'Combate'],
  ['proficiencies', 'Perícias'],
  ['skills', 'Perícias'],
  ['appearance', 'Crônica'],
  ['backstory', 'Crônica'],
];

/**
 * Resume o rascunho em poucas palavras ("Raça, Magias +1 −1"): é o que a barra
 * de salvar mostra no lugar de uma contagem de campos.
 */
export const summarizeChanges = (
  dirtyPaths: string[],
  savedSpellIds: string[],
  draftSpellIds: string[]
): string => {
  const labels: string[] = [];
  let other = 0;
  for (const path of dirtyPaths) {
    const hit = CHANGE_LABELS.find(
      ([prefix]) => path === prefix || path.startsWith(`${prefix}.`)
    );
    if (!hit) other += 1;
    else if (!labels.includes(hit[1])) labels.push(hit[1]);
  }
  const added = draftSpellIds.filter(
    (id) => !savedSpellIds.includes(id)
  ).length;
  const removed = savedSpellIds.filter(
    (id) => !draftSpellIds.includes(id)
  ).length;
  const parts = labels.map((label) =>
    label === 'Magias' && (added > 0 || removed > 0)
      ? `Magias${added ? ` +${added}` : ''}${removed ? ` −${removed}` : ''}`
      : label
  );
  if (other > 0) parts.push(other === 1 ? '1 campo' : `${other} campos`);
  return parts.join(', ');
};
