import {
  SHOPS,
  customColumnsOf,
  formatCell,
  glossaryFor,
  ownExtra,
  roleCellShown,
  shopIdOf,
  shopOf,
  splitProperty,
  statOf,
  type ICategoryView,
  type IEffectView,
  type IItemView,
  type IShop,
} from './itemCatalog';
import { isImageUrl } from './imageUrl';
import {
  ABILITY_LABELS,
  EFFECT_TYPE_LABELS,
  KIND_LABELS,
  SCOPE_LABELS,
  SLOT_LABELS,
  effectText,
  formDamageText,
  tierBonus,
  validModes,
  withTierBonus,
} from './itemFormat';

/**
 * O detalhe de um item já em texto pronto: o iframe da loja monta isto e o
 * modal do fórum (JS puro, sem React) só desenha. Mantém a mesma ordem e as
 * mesmas regras do componente `ItemCatalog/Detail`.
 */
export interface IItemDetailModel {
  crumb: string;
  name: string;
  icon: string | null;
  iconOwn: boolean;
  tier: string | null;
  tierRank: number | null;
  kind: string;
  pack: number | null;
  stats: { label: string; value: string; unit: string }[];
  statHint: boolean;
  big: {
    label: string;
    value: string;
    hints: string[];
    modes?: { label: string; value: string; range: string | null }[];
    modesNote?: string;
  } | null;
  properties: { name: string; value: string; rule: string | null }[];
  effects: { label: string; text: string }[];
  named: { title: string; scope: string; name: string; text: string }[];
  descriptionTitle: string;
  description: string | null;
  spells:
    | { name: string; description: string; mana: string; circle: string }[]
    | null;
  service: boolean;
  notes: string[];
  details: [string, string][];
}

const gil = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('pt-BR');

export function buildItemDetailModel(
  item: IItemView,
  category: ICategoryView | null,
  effectByKey: Map<string, IEffectView>,
  shops: readonly IShop[] = SHOPS
): IItemDetailModel {
  const shop = shopOf(category ? shopIdOf(category, shops) : item.shop, shops);
  const stat = statOf(item);
  const typed = item.effects.filter((e) => e.type !== 'ref');
  const named = item.effects.filter((e) => e.type === 'ref');
  const bonus = tierBonus(item.tier);
  const extras = category ? customColumnsOf(category) : [];
  const weapon = item.weapon;

  const details: [string, string][] = [];
  for (const column of extras) {
    if (column.def.role === 'properties' && item.properties.length) continue;
    const value = formatCell(column.def, ownExtra(item.extra, column.key));
    if (value !== null) details.push([column.label, value]);
  }
  if (weapon?.range && !roleCellShown(extras, item.extra, 'range')) {
    details.push(['Alcance', weapon.range]);
  }
  if (weapon?.extraRange && !extras.some((c) => c.key === 'alcanceExtra')) {
    details.push(['Alcance extra', weapon.extraRange]);
  }
  if (weapon?.shots && !extras.some((c) => c.key === 'tiros')) {
    details.push(['Tiros', String(weapon.shots)]);
  }
  if (weapon?.reload) details.push(['Recarga', String(weapon.reload)]);
  if (item.target) details.push(['Alvo', item.target]);
  if (item.slots.length) {
    details.push([
      'Slots',
      item.slots.map((s) => SLOT_LABELS[s]).join(', ') +
        (item.twoHanded ? ' · ocupa as duas mãos' : ''),
    ]);
  }
  if (item.packSize && !roleCellShown(extras, item.extra, 'packSize')) {
    details.push(['Por compra', `${item.packSize} unidades`]);
  }
  details.push(['Tipo', KIND_LABELS[item.kind]]);

  const noPrice =
    !!category?.hasStoredColumnDefs &&
    !category.columnDefs.some((d) => d.role === 'price');
  const stats: IItemDetailModel['stats'] = [];
  if (!noPrice)
    stats.push({ label: 'Custo', value: gil(item.price), unit: 'Gil' });
  if (item.availability !== null) {
    stats.push({ label: 'Dispon.', value: `${item.availability}%`, unit: '' });
  }
  if (item.tier) {
    stats.push({
      label: 'Tier',
      value: item.tier,
      unit: `${item.tierRaw ? `rank ${item.tierRaw} · ` : ''}+${bonus}`,
    });
  }

  let big: IItemDetailModel['big'] = null;
  if (stat?.value) {
    const hints: string[] = [];
    if (item.weapon?.damage.abilityMode === 'highest') {
      hints.push(
        `* = o maior entre ${item.weapon.damage.abilities
          .map((a) => ABILITY_LABELS[a])
          .join(' e ')} (regra da categoria)`
      );
    }
    if (
      item.tier &&
      item.kind !== 'consumable' &&
      item.kind !== 'ammo' &&
      item.kind !== 'thrown'
    ) {
      hints.push(
        `Inclui o bônus do tier ${item.tier}: +${bonus}. O refino (+1 a +9) soma por cópia, na ficha.`
      );
    }
    const weaponModes = validModes(item.weapon?.modes);
    const bigModes = weaponModes
      ? weaponModes.map((m) => ({
          label: m.label,
          value: formDamageText(withTierBonus(m.damage, item.tier)),
          range: m.range ?? null,
        }))
      : undefined;
    const bigModesNote = weaponModes
      ? item.weapon?.modesKind === 'sequence'
        ? 'Especial · ida e volta, um acerto para cada'
        : item.properties?.some((p) => /^h[ií]brida/i.test(p))
          ? 'Híbrida · lâmina ou tiro, sem somar'
          : 'Especial · ricocheteia: alvo 1, alvo 2 e volta à mão'
      : undefined;
    big = {
      label: stat.label,
      value: stat.value,
      hints,
      modes: bigModes,
      modesNote: bigModesNote,
    };
  }

  const fallback = category?.banner ?? null;
  const own = item.icon && isImageUrl(item.icon) ? item.icon : null;
  const fallbackOk = fallback && isImageUrl(fallback) ? fallback : null;

  return {
    crumb: `${shop.name} › ${category?.name ?? item.categoryName}`,
    name: item.name,
    icon: own ?? fallbackOk,
    iconOwn: !!own,
    tier: item.tier,
    tierRank: item.tierRaw ?? null,
    kind: KIND_LABELS[item.kind],
    pack: item.packSize ?? null,
    stats,
    statHint: item.availability !== null,
    big,
    properties: item.properties.map((p) => ({
      ...splitProperty(p),
      rule: glossaryFor(p),
    })),
    effects: typed.map((e) => ({
      label: EFFECT_TYPE_LABELS[e.type],
      text: effectText(e),
    })),
    named: named.flatMap((e) => {
      if (e.type !== 'ref') return [];
      const def = effectByKey.get(e.effectId ?? '');
      return [
        {
          title: typed.length ? 'Efeito nomeado' : 'Efeito',
          scope:
            SCOPE_LABELS[
              (def?.scope ?? e.scope) as keyof typeof SCOPE_LABELS
            ] ?? e.scope,
          name: def?.name ?? e.name,
          text: def?.description ?? '',
        },
      ];
    }),
    descriptionTitle: item.kind === 'kit' ? 'Conteúdo' : 'Descrição',
    description: item.description || null,
    spells:
      item.kind === 'grimoire' && item.contents
        ? item.contents.map((s) => ({
            name: s.name,
            description: s.description,
            mana: s.manaCost === null ? '—' : String(s.manaCost),
            circle:
              s.circle === null
                ? 'a definir'
                : s.circle === 0
                  ? 'Truque'
                  : `${s.circle}º`,
          }))
        : null,
    service: item.kind === 'service',
    notes: item.notes,
    details,
  };
}
