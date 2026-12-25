/** Table texts (pt-BR). */
import { feltDice, selection } from './engine';
import type { IMatch } from './engine';
import { capitalize, HOODED, theFoe } from './opponents';
import type { IFoe } from './opponents';
import type { IGroup } from './rules';

export const formatPoints = (n: number) => n.toLocaleString('pt-BR');

export const listText = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`;

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export const groupList = (groups: IGroup[]) =>
  listText(groups.map((g) => lower(g.name)));

const phrase = (groups: IGroup[]) => {
  const text = groupList(groups);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** What the paper slip says while nothing else was announced. */
export const hint = (
  match: IMatch,
  busy: boolean,
  held: boolean,
  foe: IFoe = HOODED,
  /** Fingers instead of a mouse. */
  touch = false
): string => {
  const press = touch ? 'Toque' : 'Clique';
  if (busy && held) return 'Chacoalhe à vontade e solte para virar o copo.';
  if (busy || match.phase === 'over') {
    return match.active === 'you'
      ? 'Os dados correm pela mesa…'
      : `${capitalize(theFoe(foe))} pega o copo…`;
  }
  if (match.phase === 'ready') {
    return `Sua vez. ${press} no copo, ou segure para chacoalhar e solte.`;
  }
  if (!match.selected.length) {
    return `${press} nos dados que quer separar. Ao menos um precisa pontuar.`;
  }
  const { bad, groups, points } = selection(match);
  if (bad.length) {
    const values = [...new Set(bad.map((id) => match.dice[id].value))].sort();
    if (values.length > 1) {
      const names = values.map((v) => `o ${v}`);
      const all = listText(names);
      return `${all.charAt(0).toUpperCase()}${all.slice(1)} não pontuam assim. Solte esses dados.`;
    }
    return bad.length > 1
      ? `Dois ${values[0]} não pontuam. Falta um para a trinca.`
      : `O ${values[0]} não pontua sozinho. Solte esse dado para continuar.`;
  }
  if (feltDice(match).length === match.selected.length) {
    return `${phrase(groups)}. Os seis pontuaram: o copo volta cheio.`;
  }
  return `${phrase(groups)}: ${formatPoints(points)} pontos.`;
};
