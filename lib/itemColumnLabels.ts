import {
  ROLE_TABLE,
  type ColumnRole,
  type ColumnType,
  type IColumnDef,
} from './itemColumns';

/**
 * Textos do construtor de colunas (rótulos de tipo e de papel, o motivo de cada
 * opção desligada). Puro: roda no cliente e nos testes.
 */

export const COLUMN_TYPE_LABELS: Record<ColumnType, string> = {
  text: 'Texto',
  longtext: 'Texto longo',
  number: 'Número',
  gil: 'Gil',
  select: 'Lista de opções',
  bool: 'Sim/não',
};

export const COLUMN_ROLE_LABELS: Record<ColumnRole, string> = {
  name: 'Nome',
  tier: 'Tier',
  price: 'Preço',
  availability: 'Disponibilidade',
  damage: 'Dano',
  ac: 'CA',
  effects: 'Efeitos',
  target: 'Alvo',
  description: 'Descrição',
  contents: 'Conteúdo',
  image: 'Imagem',
  properties: 'Propriedades',
  range: 'Alcance',
  packSize: 'Quantidade do pacote',
};

/** Por que a coluna está ligada a um campo do sistema. */
export const COLUMN_ROLE_WHY: Record<ColumnRole, string> = {
  name: 'Obrigatória: é o título do item no catálogo, na busca e no inventário da ficha.',
  price:
    'Ligada ao preço do sistema: a loja e o inventário da ficha leem daqui.',
  tier: 'Ligada ao tier do sistema: alimenta o filtro de tier do catálogo.',
  availability: 'Ligada à disponibilidade do sistema.',
  damage: 'Ligada ao dano tipado: abre a seção Arma no editor do item.',
  ac: 'Ligada à CA tipada: abre a seção Armadura no editor do item.',
  effects:
    'Ligada aos efeitos tipados: abre a seção Efeitos no editor do item.',
  target: 'Ligada ao alvo do sistema.',
  description: 'Ligada à descrição do item.',
  contents: 'Ligada ao conteúdo (livros e grimórios).',
  image: 'Ligada à imagem (ícone) do item no catálogo e no inventário.',
  properties:
    'Ligada às propriedades da arma (Leve, Versátil, Munição...) e à empunhadura.',
  range: 'Ligada ao alcance da arma, na seção Arma do editor do item.',
  packSize:
    'Ligada à quantidade de munições do pacote (número, sem a unidade).',
};

/** Tipo que a coluna ganha ao ser ligada a um papel (o primeiro que ele aceita). */
export const roleDefaultType = (role: ColumnRole): ColumnType =>
  ROLE_TABLE[role].types[0];

export type ColumnFlag = 'sortable' | 'filterable' | 'searchable' | 'required';

/**
 * Motivo de uma opção não se aplicar à coluna (`null` = se aplica). A opção
 * aparece desligada com este texto, em vez de sumir.
 */
export function flagBlockedReason(
  def: Pick<IColumnDef, 'type' | 'role'>,
  flag: ColumnFlag
): string | null {
  switch (flag) {
    case 'sortable':
      return def.type === 'longtext' ? 'Texto longo não ordena.' : null;
    case 'filterable':
      return ['number', 'gil', 'select', 'bool'].includes(def.type)
        ? null
        : 'Texto entra na busca, não em filtro.';
    case 'searchable':
      return ['text', 'longtext', 'select'].includes(def.type)
        ? null
        : 'Só texto e listas entram na busca.';
    case 'required':
      return def.role === 'name' ? 'O nome é sempre obrigatório.' : null;
  }
}
