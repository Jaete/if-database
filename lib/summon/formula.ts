/**
 * Formulas of a summon: tokenizer, recursive parser, evaluator and reading in
 * words. Pure, and nothing is ever executed as code. Only the source text is
 * stored; every result is derived from it.
 */
import { modifierOf, type AttributeKey } from '../stats';

export const FORMULA_LIMITS = {
  chars: 200,
  nodes: 60,
  /** Nesting of parentheses, function calls and unary minus. */
  depth: 16,
  value: 99999,
} as const;

/** What the summoner's sheet says. A value the sheet lacks is absent. */
export interface IInvokerContext {
  level?: number;
  proficiency?: number;
  mods: Partial<Record<AttributeKey, number>>;
  scores: Partial<Record<AttributeKey, number>>;
}

export interface IFormulaContext {
  invoker?: IInvokerContext;
  /** Scores of the creature, already resolved. */
  creature?: Partial<Record<AttributeKey, number>>;
  /** Who the invoker variables belong to, in words; 'invocador' when absent. */
  ownerLabel?: string;
}

export interface IFormulaRules {
  /** The field holds a whole number: fractions need piso() or teto(). */
  integer?: boolean;
  /** `invoker`: creature variables are refused (creature attributes). */
  variables?: 'all' | 'invoker';
  /** As in the context; only changes the error messages. */
  ownerLabel?: string;
}

export type TFormulaResult =
  | { state: 'number'; value: number; text: string }
  | { state: 'open'; text: string; missing: string[] }
  | { state: 'invalid'; text: string; error: string };

// ── Variables ──────────────────────────────────────────────────────────────

export interface IFormulaVariable {
  /** What goes into the formula. */
  name: string;
  /** Button label. */
  chip: string;
  /** How it reads inside a sentence. */
  words: string;
  owner: 'invoker' | 'creature';
  kind: 'level' | 'proficiency' | 'mod' | 'score';
  attribute?: AttributeKey;
}

const ATTRIBUTES: [AttributeKey, string][] = [
  ['str', 'FOR'],
  ['dex', 'DES'],
  ['con', 'CON'],
  ['int', 'INT'],
  ['wis', 'SAB'],
  ['cha', 'CAR'],
];

const attributeVariables = (
  owner: IFormulaVariable['owner']
): IFormulaVariable[] => {
  const suffix = owner === 'invoker' ? 'invocador' : 'criatura';
  const of = owner === 'invoker' ? 'do invocador' : 'da criatura';
  return (['mod', 'score'] as const).flatMap((kind) =>
    ATTRIBUTES.map(([attribute, short]) => {
      const chip = `${kind === 'mod' ? 'mod.' : 'valor'} ${short}`;
      const prefix = kind === 'mod' ? 'mod' : 'valor';
      return {
        name: `${prefix}_${short.toLowerCase()}_${suffix}`,
        chip,
        words: `${chip} ${of}`,
        owner,
        kind,
        attribute,
      };
    })
  );
};

export const FORMULA_VARIABLES: readonly IFormulaVariable[] = [
  {
    name: 'nivel',
    chip: 'nível',
    words: 'nível',
    owner: 'invoker',
    kind: 'level',
  },
  {
    name: 'proficiencia',
    chip: 'proficiência',
    words: 'proficiência',
    owner: 'invoker',
    kind: 'proficiency',
  },
  ...attributeVariables('invoker'),
  ...attributeVariables('creature'),
];

const VARIABLES = new Map(FORMULA_VARIABLES.map((v) => [v.name, v]));

const ALIASES = new Map([
  ['nivel_classe_vinculo', 'nivel'],
  ['bonus_proficiencia_invocador', 'proficiencia'],
  ['nivel_responsavel', 'nivel'],
  ['bonus_proficiencia_responsavel', 'proficiencia'],
  // The same variables, written for whoever is responsible for an animal.
  ...attributeVariables('invoker').map(({ name }): [string, string] => [
    name.replace('_invocador', '_responsavel'),
    name,
  ]),
]);

const DEFAULT_OWNER = 'invocador';

/** The suffix that names the owner inside a formula. */
const suffixOf = (ownerLabel: string) =>
  ownerLabel === DEFAULT_OWNER ? DEFAULT_OWNER : 'responsavel';

const wordsOfVariable = (
  variable: IFormulaVariable,
  ownerLabel = DEFAULT_OWNER
) =>
  variable.owner === 'invoker' && variable.attribute
    ? `${variable.chip} do ${ownerLabel}`
    : variable.words;

export type TFormulaFunction = 'min' | 'max' | 'piso' | 'teto';

const FUNCTIONS = new Map<string, { min: number; max: number }>([
  ['min', { min: 2, max: Infinity }],
  ['max', { min: 2, max: Infinity }],
  ['piso', { min: 1, max: 1 }],
  ['teto', { min: 1, max: 1 }],
]);

// ── Tokenizer ──────────────────────────────────────────────────────────────

type TOperator = '+' | '-' | '*' | '/';

type TToken =
  | { type: 'number'; value: number }
  | { type: 'name'; name: string }
  | { type: 'symbol'; symbol: TOperator | '(' | ')' | ';' };

class FormulaError extends Error {}

const fail = (message: string): never => {
  throw new FormulaError(message);
};

const TOKEN =
  /\s*(?:(\d+(?:[.,]\d+)?)|([A-Za-z_À-ÖØ-öø-ÿ][\wÀ-ÖØ-öø-ÿ]*)|([-+*/×÷−();]))/y;

const SYMBOL_ALIASES = new Map<string, TOperator>([
  ['×', '*'],
  ['÷', '/'],
  // The reading in words writes it, so pasting it back works.
  ['−', '-'],
]);

function tokenize(text: string): TToken[] {
  const tokens: TToken[] = [];
  let at = 0;
  while (at < text.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(text);
    if (!match) {
      const bad = text.slice(at).trim().charAt(0);
      return fail(
        bad === ','
          ? 'Separe os valores com ponto e vírgula; a vírgula é só decimal.'
          : `“${bad}” não pode ser usado aqui.`
      );
    }
    const [, number, name, symbol] = match;
    if (number) {
      tokens.push({ type: 'number', value: Number(number.replace(',', '.')) });
    } else if (name) {
      tokens.push({ type: 'name', name: name.toLowerCase() });
    } else {
      tokens.push({
        type: 'symbol',
        symbol: SYMBOL_ALIASES.get(symbol) ?? (symbol as TOperator),
      });
    }
    at = TOKEN.lastIndex;
  }
  return tokens;
}

// ── Parser ─────────────────────────────────────────────────────────────────

export type TFormulaNode =
  | { type: 'number'; value: number }
  | { type: 'variable'; name: string }
  | { type: 'negate'; operand: TFormulaNode }
  | {
      type: 'binary';
      op: TOperator;
      left: TFormulaNode;
      right: TFormulaNode;
    }
  | { type: 'call'; fn: TFormulaFunction; args: TFormulaNode[] };

const distance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    row = next;
  }
  return row[b.length];
};

const unknownName = (name: string, ownerLabel: string): string => {
  if (/^(mod|valor)_(for|des|con|int|sab|car)$/.test(name)) {
    return `“${name}” não diz de quem é: use ${name}_${suffixOf(ownerLabel)} ou ${name}_criatura.`;
  }
  let best = '';
  let bestDistance = 5;
  for (const candidate of [...VARIABLES.keys(), ...FUNCTIONS.keys()]) {
    const d = distance(name, candidate);
    if (d < bestDistance && d < candidate.length) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best
    ? `“${name}” não existe. Você quis dizer “${best}”?`
    : `“${name}” não existe. Use os botões de variáveis.`;
};

function parseTokens(tokens: TToken[], ownerLabel: string): TFormulaNode {
  let at = 0;
  let nodes = 0;
  let depth = 0;

  const make = (node: TFormulaNode) => {
    nodes += 1;
    if (nodes > FORMULA_LIMITS.nodes) fail('A fórmula é grande demais.');
    return node;
  };
  const nested = <T>(read: () => T): T => {
    depth += 1;
    if (depth > FORMULA_LIMITS.depth) {
      fail('A fórmula tem parênteses demais, um dentro do outro.');
    }
    const result = read();
    depth -= 1;
    return result;
  };
  const symbol = () => {
    const token = tokens[at];
    return token?.type === 'symbol' ? token.symbol : undefined;
  };

  const sum = (): TFormulaNode => {
    let left = product();
    for (let op = symbol(); op === '+' || op === '-'; op = symbol()) {
      at += 1;
      left = make({ type: 'binary', op, left, right: product() });
    }
    return left;
  };

  const product = (): TFormulaNode => {
    let left = unary();
    for (let op = symbol(); op === '*' || op === '/'; op = symbol()) {
      at += 1;
      left = make({ type: 'binary', op, left, right: unary() });
    }
    return left;
  };

  const unary = (): TFormulaNode => {
    if (symbol() !== '-') return atom();
    at += 1;
    return nested(() => make({ type: 'negate', operand: unary() }));
  };

  const atom = (): TFormulaNode => {
    const token = tokens[at++];
    if (!token) {
      return fail('A fórmula termina no meio. Falta um valor no fim.');
    }
    if (token.type === 'number') {
      return make({ type: 'number', value: token.value });
    }
    if (token.type === 'symbol') {
      if (token.symbol !== '(') {
        return fail(`Falta um valor antes de “${token.symbol}”.`);
      }
      return nested(() => {
        const inner = sum();
        if (symbol() !== ')') fail('Falta fechar um parêntese.');
        at += 1;
        return inner;
      });
    }
    const rules = FUNCTIONS.get(token.name);
    if (rules) {
      const fn = token.name as TFormulaFunction;
      if (symbol() !== '(') fail(`Use ${fn}( … ).`);
      at += 1;
      return nested(() => {
        const args = [sum()];
        while (symbol() === ';') {
          at += 1;
          args.push(sum());
        }
        if (symbol() !== ')') fail(`Falta fechar o parêntese de ${fn}(…).`);
        at += 1;
        if (args.length < rules.min) {
          fail(
            `${fn} compara dois valores ou mais, separados por ponto e vírgula: ${fn}(a; b).`
          );
        }
        if (args.length > rules.max) fail(`${fn} aceita um valor só.`);
        return make({ type: 'call', fn, args });
      });
    }
    const name = ALIASES.get(token.name) ?? token.name;
    if (!VARIABLES.has(name)) fail(unknownName(token.name, ownerLabel));
    return make({ type: 'variable', name });
  };

  const root = sum();
  if (at < tokens.length) {
    fail(
      symbol() === ')'
        ? 'Há um parêntese fechando sem ter sido aberto.'
        : symbol() === ';'
          ? '“;” só separa valores dentro de min(…) e max(…).'
          : 'Falta um sinal entre dois valores (+, -, × ou ÷).'
    );
  }
  return root;
}

// ── Evaluation ─────────────────────────────────────────────────────────────

const childrenOf = (node: TFormulaNode): TFormulaNode[] => {
  switch (node.type) {
    case 'negate':
      return [node.operand];
    case 'binary':
      return [node.left, node.right];
    case 'call':
      return node.args;
    default:
      return [];
  }
};

/** Names of the variables a tree uses, in order of appearance. */
export function variablesOf(node: TFormulaNode): string[] {
  const found = new Set<string>();
  const walk = (current: TFormulaNode) => {
    if (current.type === 'variable') found.add(current.name);
    childrenOf(current).forEach(walk);
  };
  walk(node);
  return [...found];
}

/** Float noise must not move a floor or a ceiling. */
const settle = (value: number) => Math.round(value * 1e9) / 1e9;

function run(node: TFormulaNode, get: (name: string) => number): number {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'variable':
      return get(node.name);
    case 'negate':
      return -run(node.operand, get);
    case 'binary': {
      const left = run(node.left, get);
      const right = run(node.right, get);
      if (node.op === '+') return left + right;
      if (node.op === '-') return left - right;
      if (node.op === '*') return left * right;
      if (right === 0) return fail('A conta divide por zero.');
      return left / right;
    }
    case 'call': {
      const args = node.args.map((arg) => run(arg, get));
      if (node.fn === 'piso') return Math.floor(settle(args[0]));
      if (node.fn === 'teto') return Math.ceil(settle(args[0]));
      return node.fn === 'min' ? Math.min(...args) : Math.max(...args);
    }
  }
}

const checkRange = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) > FORMULA_LIMITS.value) {
    fail('O resultado passa de 99.999.');
  }
  return value;
};

const isConstant = (node: TFormulaNode) => variablesOf(node).length === 0;

const constantOf = (node: TFormulaNode) => run(node, () => 0);

/** What no sheet could fix: a constant part that divides by zero or overflows. */
function checkConstants(node: TFormulaNode) {
  if (isConstant(node)) {
    checkRange(constantOf(node));
    return;
  }
  if (node.type === 'binary' && node.op === '/' && isConstant(node.right)) {
    if (constantOf(node.right) === 0) fail('A conta divide por zero.');
  }
  childrenOf(node).forEach(checkConstants);
}

/** Every variable is a whole number, so only numbers and "÷" bring fractions. */
function mayBeFraction(node: TFormulaNode): boolean {
  if (isConstant(node)) return !Number.isInteger(settle(constantOf(node)));
  if (node.type === 'call' && (node.fn === 'piso' || node.fn === 'teto')) {
    return false;
  }
  if (node.type === 'binary' && node.op === '/') return true;
  return childrenOf(node).some(mayBeFraction);
}

export type TFormulaParse =
  | { ok: true; ast: TFormulaNode }
  | { ok: false; error: string };

export function parseFormula(
  source: unknown,
  { integer, variables = 'all', ownerLabel = DEFAULT_OWNER }: IFormulaRules = {}
): TFormulaParse {
  try {
    const text = typeof source === 'string' ? source.trim() : '';
    if (!text) fail('Escreva um número ou uma fórmula.');
    if (text.length > FORMULA_LIMITS.chars) {
      fail(`A fórmula passa de ${FORMULA_LIMITS.chars} caracteres.`);
    }
    const ast = parseTokens(tokenize(text), ownerLabel);
    checkConstants(ast);
    if (
      variables === 'invoker' &&
      variablesOf(ast).some((n) => VARIABLES.get(n)?.owner === 'creature')
    ) {
      fail(
        `Os atributos da criatura só aceitam números e variáveis do ${ownerLabel}.`
      );
    }
    if (integer && mayBeFraction(ast)) {
      fail('Diga como arredondar: piso(...) ou teto(...).');
    }
    return { ok: true, ast };
  } catch (error) {
    if (error instanceof FormulaError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

/** The message a form shows, or null when the formula can be published. */
export const checkFormula = (
  source: unknown,
  rules?: IFormulaRules
): string | null => {
  const parsed = parseFormula(source, rules);
  return parsed.ok ? null : parsed.error;
};

// ── Reading in words ───────────────────────────────────────────────────────

/** A number as pt-BR writes it. */
export const formulaNumber = (value: number) =>
  String(value).replace('.', ',').replace('-', '−');

const PRECEDENCE: Record<TOperator, number> = {
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
};

const SIGNS: Record<TOperator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

function words(node: TFormulaNode, top: boolean, owner?: string): string {
  switch (node.type) {
    case 'number':
      return formulaNumber(node.value);
    case 'variable': {
      const variable = VARIABLES.get(node.name);
      return variable ? wordsOfVariable(variable, owner) : node.name;
    }
    case 'negate': {
      const inner = words(node.operand, false, owner);
      return node.operand.type === 'binary' ? `−(${inner})` : `−${inner}`;
    }
    case 'binary': {
      const side = (child: TFormulaNode, right: boolean) => {
        const text = words(child, false, owner);
        if (child.type !== 'binary') return text;
        const weaker = PRECEDENCE[child.op] < PRECEDENCE[node.op];
        const grouped =
          right &&
          PRECEDENCE[child.op] === PRECEDENCE[node.op] &&
          (node.op === '-' || node.op === '/');
        return weaker || grouped ? `(${text})` : text;
      };
      return `${side(node.left, false)} ${SIGNS[node.op]} ${side(node.right, true)}`;
    }
    case 'call': {
      const wrap = (text: string) => (top ? text : `[${text}]`);
      if (node.fn === 'piso' || node.fn === 'teto') {
        const way = node.fn === 'piso' ? 'baixo' : 'cima';
        const text = `${words(node.args[0], false, owner)}, arredondado para ${way}`;
        return top ? text : `(${text})`;
      }
      const fixed = node.args.filter((a) => a.type === 'number');
      const rest = node.args.filter((a) => a.type !== 'number');
      if (fixed.length === 1 && rest.length === 1) {
        const bound = node.fn === 'max' ? 'mínimo' : 'máximo';
        return wrap(
          `${words(rest[0], false, owner)} (${bound} ${words(fixed[0], false, owner)})`
        );
      }
      const which = node.fn === 'max' ? 'maior' : 'menor';
      return wrap(
        `o ${which} entre ${node.args.map((a) => words(a, false, owner)).join(' e ')}`
      );
    }
  }
}

export const formulaWords = (ast: TFormulaNode, ownerLabel?: string) =>
  words(ast, true, ownerLabel);

// ── Result ─────────────────────────────────────────────────────────────────

function valueOf(
  variable: IFormulaVariable,
  { invoker, creature }: IFormulaContext
): number | undefined {
  const { kind, owner, attribute } = variable;
  if (kind === 'level') return invoker?.level;
  if (kind === 'proficiency') return invoker?.proficiency;
  if (!attribute) return undefined;
  if (owner === 'invoker') {
    return (kind === 'mod' ? invoker?.mods : invoker?.scores)?.[attribute];
  }
  const score = creature?.[attribute];
  return score === undefined || kind === 'score' ? score : modifierOf(score);
}

/**
 * Data the context lacks leaves the formula open, in words: it never counts as
 * zero. An invalid source (an old draft) is reported, never thrown.
 */
export function resolveFormula(
  source: unknown,
  context: IFormulaContext = {},
  rules?: IFormulaRules
): TFormulaResult {
  const raw = typeof source === 'string' ? source.trim() : '';
  const parsed = parseFormula(source, rules);
  if (!parsed.ok) return { state: 'invalid', text: raw, error: parsed.error };

  const text = formulaWords(parsed.ast, context.ownerLabel);
  const values = new Map<string, number>();
  const missing: string[] = [];
  for (const name of variablesOf(parsed.ast)) {
    const variable = VARIABLES.get(name) as IFormulaVariable;
    const value = valueOf(variable, context);
    if (value === undefined || !Number.isFinite(value)) {
      missing.push(wordsOfVariable(variable, context.ownerLabel));
    } else {
      values.set(name, value);
    }
  }
  if (missing.length) return { state: 'open', text, missing };

  try {
    const value = checkRange(
      run(parsed.ast, (name) => values.get(name) as number)
    );
    // "+ 0" turns a negative zero into zero.
    return { state: 'number', value: Math.round(value * 100) / 100 + 0, text };
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    return { state: 'invalid', text: raw, error: error.message };
  }
}
