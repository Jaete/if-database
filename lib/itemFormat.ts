import type {
  IItemArmorClass,
  IItemDamage,
  IWeaponMode,
  ItemEffect,
  ItemEffectScope,
  ItemKind,
} from '../services/itemTopic.service';
import type { ItemSlot } from '../db/items/item.d';

/**
 * Texto de tela dos itens: rótulos em pt-BR, fórmulas e a leitura dos efeitos
 * tipados. Puro (sem React nem banco), para o servidor e o cliente usarem o
 * mesmo texto, e para os testes cobrirem.
 */

export const TIERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'] as const;

/** +N que o tier já embute (S = +6, SS = +7, SSS = +8). */
export const tierBonus = (tier: string | null | undefined): number =>
  tier ? TIERS.indexOf(tier as (typeof TIERS)[number]) : 0;

/**
 * Returns `damage` with `bonus` overridden to `tierBonus(tier)` when `tier`
 * is set and `damage.die` is not null (dice-based weapons only). Fixed-damage
 * weapons (`die === null`) and tierless items are returned unchanged.
 */
export const withTierBonus = (
  damage: IItemDamage,
  tier: string | null | undefined
): IItemDamage => {
  if (!tier || damage.die === null) return damage;
  const bonus = tierBonus(tier);
  if (bonus < 0) return damage;
  return { ...damage, bonus };
};

export const KIND_LABELS: Record<ItemKind, string> = {
  weapon: 'Arma',
  armor: 'Armadura',
  shield: 'Escudo',
  consumable: 'Consumível',
  ammo: 'Munição',
  thrown: 'Arremessável',
  kit: 'Kit',
  gear: 'Item comum',
  service: 'Serviço',
  grimoire: 'Livro',
  event: 'Evento',
  misc: 'Diversos',
};

export const KINDS = Object.keys(KIND_LABELS) as ItemKind[];

/** Ordem do boneco: as chaves são as de `equipment` na ficha. */
export const SLOT_LABELS: Record<ItemSlot, string> = {
  head: 'Cabeça',
  torso: 'Torso',
  legs: 'Pernas',
  feet: 'Pés',
  hand: 'Mão',
  offhand: 'Mão secundária',
  accessory1: 'Acessório 1',
  accessory2: 'Acessório 2',
};

export const SLOTS = Object.keys(SLOT_LABELS) as ItemSlot[];

export const SCOPE_LABELS: Record<ItemEffectScope, string> = {
  efeitosEscudos: 'Escudos',
  efeitosArmaduras: 'Armadura',
  efeitosRanged: 'À distância',
  efeitosMelee: 'Corpo a corpo',
  efeitosGerais: 'Gerais',
};

export const SCOPES = Object.keys(SCOPE_LABELS) as ItemEffectScope[];

export const ELEMENT_LABELS: Record<string, string> = {
  fogo: 'Fogo',
  gelo: 'Gelo',
  eletricidade: 'Eletricidade',
  ar: 'Ar',
  agua: 'Água',
  terra: 'Terra',
  luz: 'Luz',
  trevas: 'Trevas',
};

export const CONDITION_LABELS: Record<string, string> = {
  poison: 'Veneno',
  venom: 'Veneno forte',
  blind: 'Cegueira',
  sleep: 'Sono',
  silence: 'Silêncio',
  berserk: 'Berserk',
  immobilize: 'Imobilizado',
  mini: 'Mini',
  toad: 'Sapo',
  petrify: 'Petrificado',
  zombie: 'Zumbi',
  slow: 'Lentidão',
  stop: 'Parar',
  death: 'Morte',
  confuse: 'Confusão',
  disable: 'Incapacitado',
};

export const MODIFIER_LABELS: Record<string, string> = {
  damage: 'Dano',
  attack: 'Acerto',
  ac: 'CA',
  ignoreDef: 'Defesa ignorada',
  initiative: 'Iniciativa',
  speed: 'Deslocamento',
  range: 'Alcance',
};

export const ABILITY_LABELS: Record<string, string> = {
  str: 'FOR',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};

export const EFFECT_TYPE_LABELS: Record<ItemEffect['type'], string> = {
  damage: 'Dano',
  condition: 'Condição',
  heal: 'Cura',
  modifier: 'Modificador',
  element: 'Elemento',
  ref: 'Efeito nomeado',
  custom: 'Personalizado',
};

const label = (map: Record<string, string>, key: string) => map[key] ?? key;

/** "d12 + dex + 1" → "d12 + DES + 1" (o texto gravado fica como o fórum o deu). */
export function prettyFormula(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(
    /\b(str|dex|con|int|wis|cha)\b/gi,
    (word) => ABILITY_LABELS[word.toLowerCase()] ?? word
  );
}

/**
 * Dano bem formado: dados (count/die) ou dano fixo (die null + fixed), e
 * bônus, todos numéricos. Snapshot malformado vira null.
 */
export function validDamage(value: unknown): IItemDamage | null {
  if (typeof value !== 'object' || value === null) return null;
  const t = value as Record<string, unknown>;
  const num = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n);
  if (!num(t.count) || !num(t.bonus)) return null;
  if (num(t.die) && (t.die as number) > 0) return value as IItemDamage;
  if (t.die === null && num(t.fixed)) return value as IItemDamage;
  return null;
}

/**
 * A 2ª forma de uma arma Versátil, só se estiver inteira. Alias de `validDamage`.
 */
export const validTwoHand = validDamage;

/** "1d6+2 Contundente" a partir das partes de um IItemDamage. */
export function formDamageText(d: IItemDamage): string {
  const base = d.die ? `${d.count}d${d.die}` : String(d.fixed ?? 0);
  const withBonus = d.bonus
    ? `${base}${d.bonus > 0 ? '+' : ''}${d.bonus}`
    : base;
  return d.type ? `${withBonus} ${d.type}` : withBonus;
}

/**
 * Lista de modos bem formada (≥2 entradas, cada uma com key/label string e
 * damage válido). Snapshot malformado ou ausente vira null.
 */
export function validModes(value: unknown): IWeaponMode[] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  for (const m of value) {
    if (typeof m !== 'object' || m === null) return null;
    const mode = m as Record<string, unknown>;
    if (typeof mode.key !== 'string' || !mode.key) return null;
    if (typeof mode.label !== 'string' || !mode.label) return null;
    if (!validDamage(mode.damage)) return null;
  }
  return value as IWeaponMode[];
}

export const damageText = (damage: IItemDamage | null | undefined) =>
  prettyFormula(damage?.raw);

export const armorText = (armor: IItemArmorClass | null | undefined) =>
  prettyFormula(armor?.raw);

/**
 * Soma o refino ao alcance de arma à distância (+1m por nível), só na distância
 * MÁXIMA: "45m a 182m" com refino 2 vira "45m a 184m". A mínima fica, porque
 * abaixo dela se atira com desvantagem, e acima da máxima também. Quem chama
 * decide se a arma é à distância; o texto sem metros fica como está.
 */
export function rangeWithRefine(range: string, refine: number): string {
  if (!range || refine <= 0) return range;
  const metres = [...range.matchAll(/(?<![\d.,])(\d+)(?![.,]\d)(\s*m\b)/g)];
  const last = metres[metres.length - 1];
  if (!last || last.index === undefined) return range;
  const [whole, n, unit] = last;
  return `${range.slice(0, last.index)}${Number(n) + refine}${unit}${range.slice(
    last.index + whole.length
  )}`;
}

/** O texto de uma linha de efeito, como a mesa lê. */
export function effectText(effect: ItemEffect): string {
  switch (effect.type) {
    case 'damage': {
      const element = effect.element
        ? `de ${label(ELEMENT_LABELS, effect.element).toLowerCase()}`
        : 'não elemental';
      const when = effect.when === 'crit' ? 'em acerto crítico' : 'ao acertar';
      return `+${effect.dice || '?'} de dano ${element} · ${when}`;
    }
    case 'condition': {
      const name = label(CONDITION_LABELS, effect.condition);
      const verb = effect.mode === 'cure' ? 'Remove' : 'Aplica';
      const save = effect.save
        ? ` · teste de ${label(ABILITY_LABELS, effect.save)} CD ${effect.saveDc ?? '?'}`
        : '';
      return `${verb} ${name}${effect.touch ? ' ao tocar' : ''}${save}${
        effect.duration ? ` · ${effect.duration}` : ''
      }`;
    }
    case 'heal': {
      if (effect.resource === 'hp') return `Restaura ${effect.amount} HP`;
      const slot = effect.slotLevel
        ? `${effect.amount} de ${effect.slotLevel}º círculo`
        : effect.amount;
      return `${effect.alternative ? 'ou ' : 'Restaura espaços de magia: '}${slot}`;
    }
    case 'modifier': {
      const sign = effect.value >= 0 ? '+' : '−';
      const value = `${sign}${Math.abs(effect.value)}${effect.unit === 'percent' ? '%' : ''}`;
      return `${label(MODIFIER_LABELS, effect.target)} ${value}`;
    }
    case 'element':
      return `${label(ELEMENT_LABELS, effect.element)} no ${
        effect.mode === 'touch' ? 'toque' : 'ataque'
      }`;
    case 'ref':
      return effect.name;
    case 'custom':
      return effect.text;
  }
}

const trunc = (text: string, max = 160) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Rótulo de cada campo do relatório de importação (os que a staff reconhece). */
export const FIELD_LABELS: Record<string, string> = {
  name: 'Nome',
  kind: 'Tipo',
  tier: 'Tier',
  tierRaw: 'Rank no fórum',
  price: 'Custo',
  availability: 'Dispon.',
  description: 'Descrição',
  weapon: 'Dano',
  armor: 'CA',
  target: 'Alvo',
  effects: 'Efeito',
  contents: 'Feitiços',
  extra: 'Colunas extras',
  packSize: 'Por compra',
  slots: 'Slots',
  twoHanded: 'Duas mãos',
  properties: 'Propriedades',
  categoryName: 'Categoria',
  offShop: 'Na loja',
  notes: 'Notas',
  scope: 'Escopo',
  mechanics: 'Mecânica',
  banner: 'Banner',
  columns: 'Colunas',
  defaultSlots: 'Slots padrão',
};

/** Valor de um campo em texto curto, para o antes → depois da importação. */
export function describeValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (field === 'weapon') {
    const weapon = value as { damage?: IItemDamage; range?: string | null };
    const parts = [damageText(weapon.damage), weapon.range].filter(Boolean);
    return parts.length ? parts.join(' · ') : '—';
  }
  if (field === 'armor') return armorText(value as IItemArmorClass) || '—';
  if (field === 'effects' || field === 'mechanics') {
    const list = value as ItemEffect[];
    return list.length ? trunc(list.map(effectText).join(' · ')) : '—';
  }
  if (field === 'contents') {
    const n = (value as unknown[]).length;
    return `${n} ${n === 1 ? 'feitiço' : 'feitiços'}`;
  }
  if (field === 'offShop') return value ? 'fora da loja' : 'na loja';
  if (field === 'twoHanded') return value ? 'sim' : 'não';
  if (field === 'tier' && typeof value === 'string') return value;
  if (field === 'kind') return KIND_LABELS[value as ItemKind] ?? String(value);
  if (field === 'slots' || field === 'defaultSlots') {
    const list = (value as ItemSlot[]).map((s) => SLOT_LABELS[s] ?? s);
    return list.length ? list.join(', ') : 'nenhum';
  }
  if (Array.isArray(value)) {
    return value.length ? trunc(value.map(String).join(', ')) : '—';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.length
      ? trunc(entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · '))
      : '—';
  }
  if (field === 'price' && typeof value === 'number') {
    return value.toLocaleString('pt-BR');
  }
  return trunc(String(value));
}
