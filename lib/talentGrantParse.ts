/**
 * Lê o texto de uma origem (talento de classe, característica, característica
 * de arquétipo, item de lista, talento geral, raça) e devolve os talentos que
 * ela CONCEDE, com a confiança da leitura e o trecho de onde saíram. Puro: sem
 * banco, sem React. Testes: `npm run test:talentgrants`.
 *
 * Frases lidas (todas reais, dos tópicos do fórum):
 *   - fixo: "recebe X como talento bônus", "recebe X e Y como talentos bônus",
 *     "também recebe o talento X como bônus", "ganha o talento X, mesmo sem…";
 *   - fixo com alternativa: "Se já o possui, pode escolher entre A ou B" /
 *     "pode escolher outro talento de combate" (`fallback`);
 *   - escolha numa lista: "um dos seguintes talentos: A, B, C" (com
 *     "é tratado como se tivesse" e "ou um talento da habilidade anterior");
 *   - categoria: "um talento de combate bônus" (estilo, reserva, metamágico…);
 *   - requires: "X ou um talento que o liste como pré-requisito";
 *   - classList: "talento de Cavaleiro", "três talentos de guerreiro";
 *   - por nível: "No 10º nível…", "Nos níveis 15 e 17…", `onRepeat`;
 *   - flags: ignorar pré-requisitos, deve atender, tratar como, nível como BBA.
 * Não é concessão: "ganha os benefícios do talento X", talento do aliado, da
 * montaria ou do familiar, o talento que se concede a si mesmo, "+1 por talento".
 */
import type { GrantTarget, ITalentGrant } from './talentGrants';
import { talentNameKey } from './talentLock';

export type GrantConfidence = 'alta' | 'media' | 'baixa';

export type OriginKind =
  'talent' | 'feature' | 'arch' | 'cat' | 'general' | 'race';

export interface IGrantParseContext {
  kind?: OriginKind;
  /** O nome da origem: serve para descartar a concessão de si mesmo. */
  selfName?: string;
  /** Slug da classe dona da origem. */
  classSlug?: string;
  /** Os nomes de talento conhecidos: protegem "A e B" de virar dois nomes. */
  knownNames?: readonly string[];
  /** As classes: resolvem "talento de Cavaleiro" no slug. */
  classes?: readonly { name: string; slug: string; aliases?: string[] }[];
}

export interface IParsedGrant {
  grant: ITalentGrant;
  confidence: GrantConfidence;
  /** A frase de onde saiu. */
  excerpt: string;
}

export type ExcludeReason =
  | 'beneficios'
  | 'aliado-montaria-familiar'
  | 'self'
  | 'progressao-da-classe'
  | 'lista-sem-nomes'
  | 'sem-concessao-anterior';

export interface IExcludedGrant {
  reason: ExcludeReason;
  excerpt: string;
  /** Os nomes que o trecho citava, quando há. */
  names?: string[];
}

export interface IGrantParseResult {
  grants: IParsedGrant[];
  excluded: IExcludedGrant[];
}

/** Dobra acento e caixa sem mudar o comprimento (os índices valem no original). */
const fold = (s: string) =>
  Array.from(s)
    .map((ch) => ch.normalize('NFD')[0])
    .join('')
    .toLowerCase();

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
};
const toCount = (w?: string) => (w ? (NUMBER_WORDS[w] ?? (Number(w) || 1)) : 1);

const CONNECTORS = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'em',
  'com',
  'a',
  'à',
  'para',
  'no',
  'na',
  'ao',
  'nas',
  'nos',
  'e',
  'sem',
]);
const NOT_A_NAME = new Set([
  'ele',
  'ela',
  'você',
  'voce',
  'um',
  'uma',
  'o',
  'a',
  'os',
  'as',
  'se',
  'caso',
  'esse',
  'essa',
  'este',
  'esta',
  'também',
  'além',
  'qualquer',
  'outro',
  'outra',
  'mesmo',
  'sem',
]);

const VERB =
  '(?:receb\\w+|ganh\\w+|adquir\\w+|obt\\w+|conced\\w+|escolh\\w+|selecion\\w+)';
const BONUS = '(?:bonus|adicion(?:al|ais)|extras?)';

const stripQuotes = (s: string) => s.replace(/["“”'‘’«»]/g, '');
const stripParens = (s: string) => s.replace(/\([^)]*\)/g, ' ');
const clean = (s: string) =>
  stripParens(stripQuotes(s))
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:—–-]+|[\s,.;:—–-]+$/g, '')
    .trim();

/** "Saque Rápido", "Tiro à Queima-Roupa": maiúsculas e conectores. */
function validName(raw: string): boolean {
  const tokens = raw.split(' ').filter(Boolean);
  if (tokens.length === 0 || tokens.length > 7) return false;
  if (NOT_A_NAME.has(tokens[0].toLowerCase())) return false;
  if (!/^[A-ZÀ-Þ0-9]/.test(tokens[0])) return false;
  if (CONNECTORS.has(tokens[tokens.length - 1].toLowerCase())) return false;
  return tokens.every(
    (t) => /^[A-ZÀ-Þ0-9]/.test(t) || CONNECTORS.has(t.toLowerCase())
  );
}

/** O começo de um texto que é nome: para no primeiro token que não é. */
function leadingName(text: string): { name: string; truncated: boolean } {
  const tokens = text.split(' ').filter(Boolean);
  let end = 0;
  while (
    end < tokens.length &&
    (/^[A-ZÀ-Þ0-9]/.test(tokens[end]) ||
      (end > 0 && CONNECTORS.has(tokens[end].toLowerCase())))
  )
    end += 1;
  const truncated = end < tokens.length;
  while (end > 0 && CONNECTORS.has(tokens[end - 1].toLowerCase())) end -= 1;
  return { name: tokens.slice(0, end).join(' '), truncated };
}

interface INameList {
  names: string[];
  /** Algum separador foi "ou": escolha, não soma. */
  hasOu: boolean;
}

/**
 * "A, B e C" → nomes. Para na primeira peça que não é nome ("mesmo que não
 * possua…"). Com `known`, "Criar Armas e Armaduras Mágicas" fica inteiro.
 */
function parseNameList(text: string, known?: ReadonlySet<string>): INameList {
  // "Destruição Aprimorada no 3º nível": o nível depois do nome não é do nome.
  const cut = (stripParens(text).split(/\s[—–]\s|[.;]/)[0] ?? '').replace(
    /\s+(?:no|na|ao)\s+\d{1,2}\s*[ºo°]?(?:\s+n[ií]vel)?\b.*$/i,
    ''
  );
  const normalized = cut.replace(/,\s+(e|ou)\s+/g, ' $1 ');
  const parts = normalized.split(/(,\s*|\s+ou\s+|\s+e\s+)/);
  const pieces: { text: string; sep: string }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    pieces.push({ text: parts[i], sep: parts[i + 1] ?? '' });
  }
  // Junta peças vizinhas quando a junção é um nome conhecido.
  if (known) {
    for (let i = 0; i < pieces.length; i += 1) {
      for (let span = 3; span >= 2; span -= 1) {
        if (i + span > pieces.length) continue;
        const joined = pieces
          .slice(i, i + span)
          .map((p, k, arr) => p.text + (k < arr.length - 1 ? p.sep : ''))
          .join('');
        if (known.has(talentNameKey(clean(joined)))) {
          pieces.splice(i, span, {
            text: joined,
            sep: pieces[i + span - 1].sep,
          });
          break;
        }
      }
    }
  }
  const names: string[] = [];
  let hasOu = false;
  for (const piece of pieces) {
    const { name, truncated } = leadingName(
      clean(
        piece.text
          .replace(/^(?:o|a|os|as)\s+(?:talentos?\s+)?/i, '')
          .replace(/^talentos?\s+/i, '')
      )
    );
    if (!validName(name)) break;
    names.push(name);
    if (truncated) break;
    if (/ou/.test(piece.sep)) hasOu = true;
  }
  return { names, hasOu };
}

const CATEGORY_MAP: Record<string, string> = {
  combate: 'combate',
  estilo: 'estilo',
  reserva: 'reserva',
  'trabalho em equipe': 'trabalho-em-equipe',
  tecnologia: 'tecnologia',
  metacanto: 'metacanto',
};

const CATEGORY_RE = new RegExp(
  `(${VERB})\\s+(?:(um|uma|dois|duas|tres|quatro|cinco|\\d+)\\s+)?(?:outro\\s+)?talentos?\\s+(?:(?:d[eoa]s?\\s+)?(?:lista\\s+)?)(combate|estilo|reserva|trabalho em equipe|tecnologia|metamagic\\w*|metamagi\\w*|metacanto|racial|maestria\\s+(?:de|em)\\s+[a-z]+(?:\\s+ou\\s+[a-z]+)?|criacao de itens(?:\\s+ou\\s+metamagic\\w*)?|defensiva|conduto\\w*)\\b`
);

const FALLBACK_START =
  /^(?:se|caso)\b[^,]*\b(?:ja\s+(?:o\s+)?(?:possui|possuir|possua|tiver|tem|tenha)|possui\s+ess[ea]|possuir\s+ess[ea])/;

const NON_SUBJECT =
  /(montaria|famil|chocobo|aliad|companheir|espectro|avatar|eidolon|parceir)/;

const IGNORE_PREREQ =
  /(?:mesmo\s+(?:que\s+(?:ele\s+|ela\s+)?nao|sem)\b[^.;]{0,50}?pre-?requisit|ignorand\w*\s+(?:os\s+|quaisquer\s+|todos\s+os\s+)?pre-?requisit|ignor\w+\s+(?:os\s+|quaisquer\s+)?pre-?requisit|sem\s+(?:precisar\s+|necessidade\s+de\s+)?(?:cumprir|atender)[^.;]{0,50}?pre-?requisit|nao\s+precis\w+\s+(?:atender|cumprir)[^.;]{0,50}?pre-?requisit)/;
const MUST_MEET =
  /(?:\b(?:deve|devem|precisa|precisam)\b[^.;]{0,30}?(?:atender|cumprir)[^.;]{0,50}?pre-?requisit|desde\s+que\s+(?:cumpra|atenda)[^.;]{0,30}pre-?requisit)/;
const LEVEL_AS_BAB =
  /(?:tratando|tratar|considerando|usando)\s+(?:seu\s+)?nivel\s+de\s+personagem\s+como\s+(?:seu\s+)?(?:bba|bonus\s+de\s+ataque\s+base)/;
const NOTE_CONDITION = [
  /(?:quando|enquanto)\s+(?:estiver\s+)?(?:usando|usar|empunh\w+|vestindo|equipad\w+)[^,.;]*/,
  /(?:mas\s+)?so\s+(?:funcionam?|vale|valem|se\s+aplicam?)[^,.;]*/,
  /(?:mas\s+)?(?:estes|esses|este|esse)\s+talentos?\s+se\s+aplicam?\s+apenas[^,.;]*/,
];

/** Frase com a posição no texto original. */
interface ISentence {
  text: string;
  start: number;
}

function splitSentences(text: string): ISentence[] {
  const out: ISentence[] = [];
  const re = /[^.!?;\n]+(?:[.!?;]+|(?=\n)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const t = m[0].trim();
    if (t) out.push({ text: t, start: m.index });
  }
  return out;
}

function parseLevels(f: string): number[] | undefined {
  const list =
    /nos?\s+niveis?\s+(\d{1,2}(?:\s*,\s*\d{1,2})*(?:\s+e\s+\d{1,2})?)/.exec(f);
  if (list) {
    const levels = (list[1].match(/\d{1,2}/g) ?? []).map(Number);
    if (levels.length) return levels;
  }
  const one =
    /(?:\bno|\bna|\bao|a\s+partir\s+d[oa]|\bat[eé]\s+o)\s+(\d{1,2})\s*[ºo°]?\s*nivel/.exec(
      f
    );
  if (one) return [Number(one[1])];
  return undefined;
}

/** Tira as marcas de negrito soltas: "\0BNome\0C" vira "Nome". */
export const normalizeMarks = (text: string) =>
  text.replace(/\u0000B([^\u0000]{1,60})\u0000C/g, '$1').replace(/\u0000/g, '');

const excerptOf = (s: string) => (s.length > 320 ? `${s.slice(0, 317)}...` : s);

interface IWork {
  grants: IParsedGrant[];
  excluded: IExcludedGrant[];
  seq: number;
  known?: ReadonlySet<string>;
}

interface IFlags {
  ignorePrerequisites?: boolean;
  levelAsBab?: boolean;
  note?: string;
}

function readFlags(s: string, f: string): IFlags {
  const flags: IFlags = {};
  if (IGNORE_PREREQ.test(f)) flags.ignorePrerequisites = true;
  else if (MUST_MEET.test(f)) flags.ignorePrerequisites = false;
  if (LEVEL_AS_BAB.test(f)) flags.levelAsBab = true;
  for (const re of NOTE_CONDITION) {
    const m = re.exec(f);
    if (m) {
      flags.note = clean(s.slice(m.index, m.index + m[0].length)).slice(0, 140);
      break;
    }
  }
  return flags;
}

/** O alvo "um talento que o liste / exija X como pré-requisito", ou null. */
function readRequires(
  s: string,
  f: string,
  lastName?: string
): { target: GrantTarget; end: number; start: number } | null {
  const m =
    /(?:um|qualquer|algum|outro|esse|este)\s+(?:outro\s+)?talento\s+(?:que\s+)?(?:o\s+)?(?:tenha|tiver|liste|exija|requeira|requer)\s*(.*)/.exec(
      f
    );
  if (!m) return null;
  const hasPronoun = /que\s+o\s+(?:liste|exija|tenha)/.test(m[0]);
  let name = '';
  if (hasPronoun) name = lastName ?? '';
  else {
    const tailStart = m.index + m[0].length - m[1].length;
    const tail = s.slice(tailStart);
    const stop =
      /\s+como\s+(?:um\s+)?pre-?requisito|\s+e\s+cumpr|[,.;]|$/i.exec(
        fold(tail)
      );
    const raw = clean(tail.slice(0, stop ? stop.index : tail.length));
    if (validName(raw)) name = raw;
  }
  if (!name) return null;
  return {
    target: { kind: 'requires', name },
    start: m.index,
    end: m.index + m[0].length,
  };
}

const AFTER_CLASS = new Set([
  'para',
  'que',
  'no',
  'na',
  'e',
  'ou',
  'usando',
  'em',
  'se',
  'quando',
  'como',
  'desde',
  'mesmo',
  'sem',
  'por',
  'a',
  'o',
]);

function resolveClass(
  words: string[],
  classes: IGrantParseContext['classes']
): { slug: string; used: number } | null {
  if (!classes) return null;
  for (let n = Math.min(3, words.length); n >= 1; n -= 1) {
    const phrase = words.slice(0, n).join(' ');
    const key = fold(phrase)
      .replace(/[^a-z ]/g, '')
      .trim();
    const singular = key.replace(/s$/, '');
    for (const c of classes) {
      const variants = [c.name, ...(c.aliases ?? [])];
      if (fold(c.name) === 'ladrao') variants.push('Ladino');
      for (const v of variants) {
        const vk = fold(v)
          .replace(/[^a-z ]/g, '')
          .trim();
        if (
          (vk === key ||
            vk === singular ||
            vk.replace(/s$/, '') === singular) &&
          (n === words.length || AFTER_CLASS.has(fold(words[n])))
        )
          return { slug: c.slug, used: n };
      }
    }
  }
  return null;
}

/** Concessões de UMA frase, sem o rótulo da opção. */
function readSentenceInner(
  sentence: ISentence,
  ctx: IGrantParseContext,
  work: IWork,
  last: IParsedGrant | undefined
): IParsedGrant[] {
  const s = sentence.text;
  const f = fold(s);
  const out: IParsedGrant[] = [];
  const excerpt = excerptOf(s);
  const levels = parseLevels(f);
  const selfKey = ctx.selfName ? talentNameKey(ctx.selfName) : '';
  const lastName =
    last && 'names' in last.grant.target
      ? last.grant.target.names[0]
      : undefined;
  const nextId = () => `g${(work.seq += 1)}`;
  const flags = readFlags(s, f);
  if (/^(?:em\s+)?quais\b/.test(f)) return [];
  const temporary =
    /(?:^enquanto\s+(?:estiver\s+)?(?:nesse|neste|em)\b|modo\s+sustentado)/.test(
      f
    );

  const push = (
    target: GrantTarget,
    confidence: GrantConfidence,
    extra: Partial<ITalentGrant> = {}
  ) => {
    const grant: ITalentGrant = { id: nextId(), target, ...extra };
    if (levels) grant.levels = levels;
    if (flags.ignorePrerequisites !== undefined)
      grant.ignorePrerequisites = flags.ignorePrerequisites;
    if (flags.levelAsBab) grant.levelAsBab = true;
    if (flags.note && !grant.note) grant.note = flags.note;
    if (temporary)
      grant.note = [grant.note, 'temporário'].filter(Boolean).join('; ');
    const item = {
      grant,
      confidence: temporary ? ('baixa' as GrantConfidence) : confidence,
      excerpt,
    };
    out.push(item);
    return item;
  };

  const subjectBlocked = (index: number) => {
    const prefix = f.slice(0, index);
    const clauses = prefix.split(/[,:;]/);
    let clause = clauses.pop() ?? '';
    // ", e recebe X": o sujeito está na oração de antes.
    if (/^\s*(?:e|mas)\b/.test(clause))
      clause = `${clauses.pop() ?? ''} ${clause}`;
    if (/\b(?:tanto|quanto)\b/.test(clause)) return false;
    return NON_SUBJECT.test(clause);
  };
  const forNonSubject = (index: number) =>
    /para\s+(?:o\s+|a\s+|seu\s+|sua\s+)?(?:famil|montaria|aliad|companheir)/.test(
      f.slice(index)
    );
  const exclude = (reason: ExcludeReason, names?: string[]) =>
    work.excluded.push({ reason, excerpt, ...(names ? { names } : {}) });

  /** Descarta o que é de aliado ou o próprio talento; devolve se ficou algo. */
  const accept = (names: string[], index: number): string[] | null => {
    if (subjectBlocked(index) || forNonSubject(index)) {
      exclude('aliado-montaria-familiar', names);
      return null;
    }
    if (
      ctx.kind === 'talent' &&
      selfKey &&
      names.some((n) => talentNameKey(n) === selfKey)
    ) {
      exclude('self', names);
      return null;
    }
    return names;
  };
  const selfNote = (names: string[]) =>
    (ctx.kind === 'feature' || ctx.kind === 'arch') &&
    selfKey &&
    names.some((n) => talentNameKey(n) === selfKey)
      ? 'talento descrito no próprio texto da característica'
      : undefined;

  // ---- onRepeat: "pode selecionar esse talento novamente para obter …"
  const repeat =
    /(?:selecionar|escolher)\s+(?:esse|este)\s+talento\s+novamente\s+para\s+(?:obter|receber|ganhar)\s+/.exec(
      f
    );
  if (repeat) {
    const req = readRequires(s, f, lastName);
    if (last && req) {
      last.grant.onRepeat = req.target;
      const where = levels ? ` nos níveis ${levels.join(' e ')}` : '';
      last.grant.note = [last.grant.note, `repete${where}`]
        .filter(Boolean)
        .join('; ');
    }
    return [];
  }

  // ---- fallback: "Se já o possui, pode escolher entre A ou B"
  if (FALLBACK_START.test(f)) {
    const comma = s.indexOf(',');
    const bodyS = comma >= 0 ? s.slice(comma + 1) : s;
    const bodyF = fold(bodyS);
    let target: GrantTarget | null = null;
    let confidence: GrantConfidence = 'media';
    const between = /(?:entre|escolher|receber)\s+(.+)/.exec(bodyF);
    const req = readRequires(bodyS, bodyF, lastName);
    const outro =
      /(?:outro|qualquer outro)\s+talento\s+(?:de\s+)?(combate|estilo|reserva)\b/.exec(
        bodyF
      );
    if (req) target = req.target;
    else if (/qualquer\s+(?:outro\s+)?que\s+o\s+(?:liste|exija)/.test(bodyF)) {
      if (lastName) target = { kind: 'requires', name: lastName };
    } else if (outro) {
      target = { kind: 'category', category: CATEGORY_MAP[outro[1]] };
    } else if (between && /\bentre\b/.test(bodyF)) {
      const at = bodyF.indexOf('entre') + 'entre'.length;
      const list = parseNameList(bodyS.slice(at), work.known);
      if (list.names.length >= 2) target = { kind: 'oneOf', names: list.names };
    }
    if (!target && /outro\s+talento|versao\s+aprimorada/.test(bodyF)) {
      target = {
        kind: 'free',
        label: clean(
          bodyS.replace(/^.*?\b(?:pode\s+)?(?:escolher|receber)\s+/i, '')
        ).slice(0, 100),
      };
      confidence = 'baixa';
    }
    if (!target) return [];
    if (!last) {
      exclude('sem-concessao-anterior');
      return [];
    }
    last.grant.fallback = target;
    if (confidence === 'baixa' && last.confidence === 'alta')
      last.confidence = 'media';
    return [];
  }

  // ---- "um dos seguintes talentos: A, B, C" (inclui "tratado como se tivesse")
  const oneOf = /(?:um|uma)\s+d[oe]s\s+seguintes\s+talentos/.exec(f);
  if (oneOf) {
    const treatAs = /como\s+se\s+(?:tivesse|possuisse)\s*$/.test(
      f.slice(0, oneOf.index).trim()
    );
    const colon = f.indexOf(':', oneOf.index);
    if (colon < 0) {
      exclude('lista-sem-nomes');
      return [];
    }
    const head = f.slice(oneOf.index, colon);
    const previous = /duas\s+habilidades\s+anteriores/.test(head)
      ? ['previous:1', 'previous:2']
      : /habilidade\s+anterior/.test(head)
        ? ['previous:1']
        : undefined;
    const list = parseNameList(s.slice(colon + 1), work.known);
    if (list.names.length === 0) {
      exclude('lista-sem-nomes');
      return [];
    }
    const names = accept(list.names, oneOf.index);
    if (!names) return [];
    push(
      {
        kind: 'oneOf',
        names,
        ...(previous ? { includeFrom: previous } : {}),
      },
      names.length >= 2 ? 'alta' : 'media',
      treatAs ? { treatAs: true } : {}
    );
    return out;
  }

  // ---- "X ou um talento que o liste como pré-requisito"
  const orSelf = new RegExp(
    `${VERB}\\s+(?:o\\s+)?(?:talento\\s+)?([^.;:]+?)\\s+ou\\s+(?:um|qualquer)\\s+(?:outro\\s+)?talento\\s+que\\s+o\\s+(?:liste|exija|tenha)\\s+como\\s+(?:um\\s+)?pre-?requisito`
  ).exec(f);
  if (orSelf) {
    const nameStart = f.indexOf(orSelf[1], orSelf.index);
    const name = clean(s.slice(nameStart, nameStart + orSelf[1].length));
    if (validName(name)) {
      const names = accept([name], orSelf.index);
      if (!names) return [];
      push({ kind: 'requires', name, orSelf: true }, 'alta');
      return out;
    }
  }

  // ---- "um talento que exija / tenha X como pré-requisito"
  const requires = readRequires(s, f, lastName);
  if (requires && new RegExp(VERB).test(f.slice(0, requires.start))) {
    const name = (requires.target as { name: string }).name;
    const names = accept([name], requires.start);
    if (!names) return [];
    push(requires.target, 'media');
    return out;
  }

  // ---- categoria / lista própria sem catálogo
  const cat = CATEGORY_RE.exec(f);

  if (cat) {
    const phrase = cat[3];
    const after = f.slice(
      cat.index + cat[0].length,
      cat.index + cat[0].length + 60
    );
    const hasBonus = new RegExp(`\\b${BONUS}\\b`).test(after);
    const choosing = /^(?:escolh|selecion)/.test(cat[1]);
    // "um talento de combate que possua": escolhe entre os que já tem.
    if (/^\s*que\s+(?:ele\s+|ela\s+)?possu/.test(after)) return [];
    if (
      (hasBonus || choosing) &&
      (/aliad|conced/.test(f.slice(cat.index)) || subjectBlocked(cat.index))
    ) {
      exclude('aliado-montaria-familiar');
      return [];
    }
    if ((hasBonus || choosing) && !subjectBlocked(cat.index)) {
      const count = cat[2] ? toCount(cat[2]) : 1;
      const extra: Partial<ITalentGrant> = count > 1 ? { count } : {};
      const mapped =
        CATEGORY_MAP[phrase] ??
        (/^metamagi/.test(phrase) ? 'metamagia' : undefined);
      if (/que\s+exija\s+um\s+talento\s+de\s+estilo/.test(f))
        extra.note =
          'ou qualquer talento que exija um talento de estilo como pré-requisito';
      if (mapped && !/\bou\b/.test(phrase)) {
        push(
          { kind: 'category', category: mapped },
          hasBonus ? 'alta' : 'media',
          extra
        );
      } else {
        const label = clean(
          s.slice(f.indexOf('talento', cat.index), cat.index + cat[0].length)
        );
        push({ kind: 'free', label }, 'baixa', extra);
      }
      return out;
    } else if (subjectBlocked(cat.index)) {
      exclude('aliado-montaria-familiar');
      return [];
    }
  }

  // ---- "talento de Cavaleiro", "três talentos de guerreiro"
  if (ctx.classes && !/\ba\s+cada\b/.test(f)) {
    const re =
      /(?:(um|uma|dois|duas|tres|quatro|cinco|\d+)\s+)?(?:qualquer\s+)?(?:outro\s+)?talentos?\s+(?:avancados?\s+)?d[eoa]s?\s+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(f))) {
      const before = f.slice(Math.max(0, m.index - 25), m.index);
      if (!new RegExp(`${VERB}\\s*(?:o\\s+|um\\s+)?$`).test(before)) continue;
      const rest = s
        .slice(m.index + m[0].length)
        .split(/[\s,.;:]+/)
        .filter(Boolean);
      const hit = resolveClass(rest, ctx.classes);
      if (!hit) continue;
      if (
        ctx.classSlug === hit.slug &&
        (ctx.kind === 'feature' || ctx.kind === 'arch')
      ) {
        exclude('progressao-da-classe');
        return [];
      }
      if (subjectBlocked(m.index)) {
        exclude('aliado-montaria-familiar');
        return [];
      }
      const count = m[1] ? toCount(m[1]) : 1;
      const replaced = /no\s+lugar\s+d[eoa]s?\s+(.+?)(?:[.;]|$)/.exec(f);
      push({ kind: 'classList', classSlug: hit.slug }, 'alta', {
        ...(count > 1 ? { count } : {}),
        ...(replaced
          ? {
              note: `no lugar de ${clean(
                s.slice(
                  replaced.index + replaced[0].indexOf(replaced[1]),
                  replaced.index +
                    replaced[0].indexOf(replaced[1]) +
                    replaced[1].length
                )
              )}`,
            }
          : {}),
      });
      return out;
    }
  }

  // ---- "um talento a sua escolha" (raça)
  const freeChoice = new RegExp(
    `${VERB}\\s+(?:um|uma)\\s+talento\\s+(?:a|à)\\s+(?:sua|seu)\\s+escolha`
  ).exec(f);
  if (freeChoice) {
    push({ kind: 'free', label: 'um talento à sua escolha' }, 'media');
    return out;
  }

  // ---- "conta como possuir o talento X" / "tratado como se possuísse o talento X"
  const counts =
    /(?:conta|contam)\s+como\s+(?:possuir|ter)\s+(?:o\s+)?talento\s+/.exec(f) ??
    /(?:tratad|considerad)[oa]s?\s+como\s+se\s+(?:tivesse|possuisse)s?\s+(?:o\s+|os\s+)?talentos?\s+/.exec(
      f
    );
  if (counts) {
    const at = counts.index + counts[0].length;
    const list = parseNameList(s.slice(at), work.known);
    if (list.names.length) {
      const names = accept(list.names, counts.index);
      if (!names) return [];
      const note = selfNote(names);
      push(
        list.hasOu && names.length > 1
          ? { kind: 'oneOf', names }
          : { kind: 'named', names },
        'media',
        { treatAs: true, ...(note ? { note } : {}) }
      );
      return out;
    }
  }
  if (/(?:conta|contam)\s+como\s+possuir\b/.test(f)) {
    // "conta como possuir o talento X" sem nome válido: nada a ler.
  }

  // ---- "ganha os benefícios do talento X": não concede o talento.
  const benefit =
    /(?:ganh\w+|receb\w+)\s+(?:os\s+)?beneficios?\s+d[oe]s?\s+talentos?\s+/.exec(
      f
    );
  if (benefit) {
    const list = parseNameList(
      s.slice(benefit.index + benefit[0].length),
      work.known
    );
    exclude('beneficios', list.names);
    return [];
  }

  // ---- fixo: "recebe X [e Y] como talento bônus"
  const named = new RegExp(
    `(${VERB})\\s+(?:o\\s+|os\\s+)?(?:talentos?\\s+(?:avancados?\\s+)?(?:d[eoa]s?\\s+[a-z]+\\s+)?)?([^.;:]+?)\\s+como\\s+(?:um\\s+|uns\\s+)?(?:talentos?\\s+)?${BONUS}\\b`,
    'g'
  );
  let nm: RegExpExecArray | null;
  while ((nm = named.exec(f))) {
    const listStart = nm.index + nm[0].indexOf(nm[2], nm[1].length);
    const raw = s.slice(listStart, listStart + nm[2].length);
    if (
      /^(?:um|uma|dois|duas|tres|\d+|qualquer|algum|outro)\b/i.test(fold(raw))
    ) {
      named.lastIndex = nm.index + 1;
      continue;
    }
    const list = parseNameList(raw, work.known);
    if (list.names.length === 0) {
      named.lastIndex = nm.index + 1;
      continue;
    }
    const names = accept(list.names, nm.index);
    if (!names) {
      named.lastIndex = nm.index + 1;
      continue;
    }
    const note = selfNote(names);
    const tooLong = names.some((n) => n.split(' ').length > 5);
    const tanto = /\b(?:tanto|quanto)\b/.test(f.slice(0, nm.index));
    push(
      list.hasOu && names.length > 1
        ? { kind: 'oneOf', names }
        : { kind: 'named', names },
      tooLong || tanto || note ? 'media' : 'alta',
      {
        ...(note ? { note } : {}),
        ...(tanto ? { note: 'a montaria também recebe' } : {}),
      }
    );
  }
  if (out.length) return out;

  // ---- "ganha os talentos bônus X": a palavra "bônus" antes do nome
  const bonusFirst =
    /(?:receb\w+|ganh\w+|adquir\w+)\s+(?:o|os)\s+talentos?\s+(?:b[oô]nus|adicion(?:al|ais)|extras?)\s+/.exec(
      f
    );
  if (bonusFirst) {
    const list = parseNameList(
      s.slice(bonusFirst.index + bonusFirst[0].length),
      work.known
    );
    const names = list.names.length
      ? accept(list.names, bonusFirst.index)
      : null;
    if (names) {
      push({ kind: 'named', names }, 'media');
      return out;
    }
  }

  // ---- "um talento bônus dentre os talentos aprimorados para manobras"
  const among =
    /(?:receb\w+|ganh\w+|escolh\w+)\s+(?:um|uma)\s+talento\s+b[oô]nus\s+dentre\s+([^,.;]+)/.exec(
      f
    );
  if (among && !subjectBlocked(among.index)) {
    push(
      {
        kind: 'free',
        label: clean(
          s.slice(
            among.index + among[0].length - among[1].length,
            among.index + among[0].length
          )
        ),
      },
      'baixa'
    );
    return out;
  }

  // ---- fixo sem "como bônus": "ganha o talento X, mesmo sem cumprir…"
  const plain = new RegExp(
    `(?:receb\\w+|ganh\\w+|adquir\\w+|obt\\w+)\\s+(?:o\\s+)?talento\\s+(?:avancado\\s+)?(?:d[eoa]\\s+[a-z]+\\s+)?`
  ).exec(f);
  if (plain) {
    const at = plain.index + plain[0].length;
    const tokens = s.slice(at).split(/\s+/);
    const nameTokens: string[] = [];
    for (const t of tokens) {
      const bare = t.replace(/[,.;:]+$/, '');
      const ok =
        /^["“]?[A-ZÀ-Þ0-9]/.test(bare) ||
        (bare !== 'e' &&
          CONNECTORS.has(bare.toLowerCase()) &&
          nameTokens.length > 0);
      if (!ok) break;
      nameTokens.push(bare);
      if (/[,.;:]$/.test(t)) break;
    }
    while (
      nameTokens.length &&
      CONNECTORS.has(nameTokens[nameTokens.length - 1].toLowerCase())
    )
      nameTokens.pop();
    const name = clean(nameTokens.join(' '));
    if (validName(name)) {
      const names = accept([name], plain.index);
      if (!names) return [];
      push({ kind: 'named', names }, 'media');
      return out;
    }
  }
  return out;
}

const LABEL_NOT_OPTION = /^(?:benef|pre-?requisit|especial|normal|efeito|nota)/;

/** Uma opção de lista ("Lâmina e Escudo: O gladiador ganha…"): o rótulo. */
function readSentence(
  sentence: ISentence,
  ctx: IGrantParseContext,
  work: IWork,
  last: IParsedGrant | undefined
): IParsedGrant[] {
  const found = readSentenceInner(sentence, ctx, work, last);
  const label = /^([A-ZÀ-Þ][^:.\n]{1,40}):\s/.exec(sentence.text)?.[1];
  if (label && !LABEL_NOT_OPTION.test(fold(label))) {
    for (const g of found) g.grant.detailLabel = clean(label);
  }
  return found;
}

/** Concessões de UMA frase. `last` = a concessão anterior (para o fallback). */

/**
 * As concessões de talento que o texto traz. `ctx` ajuda a descartar falsos
 * positivos (o talento que se concede a si mesmo) e a resolver classes.
 */
export function parseTalentGrants(
  text: string,
  ctx: IGrantParseContext = {}
): IGrantParseResult {
  const work: IWork = {
    grants: [],
    excluded: [],
    seq: 0,
    known: ctx.knownNames
      ? new Set(ctx.knownNames.map((n) => talentNameKey(clean(n))))
      : undefined,
  };
  // O fórum deixa marcas de negrito (NUL + B ... NUL + C) em volta de nomes.
  const sentences = splitSentences(normalizeMarks(text));

  // Por frase: as concessões dela; serve para repassar flags da frase seguinte.
  const perSentence: IParsedGrant[][] = [];
  let last: IParsedGrant | undefined;
  for (const sentence of sentences) {
    const found = readSentence(sentence, ctx, work, last);
    perSentence.push(found);
    if (found.length) last = found[found.length - 1];
    work.grants.push(...found);
  }
  // "Ele não precisa atender aos pré-requisitos": frase sem concessão própria
  // que fala do talento recebido nas frases de cima.
  for (let i = 1; i < sentences.length; i += 1) {
    if (perSentence[i].length) continue;
    const f = fold(sentences[i].text);
    if (!/pre-?requisit/.test(f)) continue;
    if (
      !/^(?:ele|ela|deve|devem|ainda|nao\s+precis|o\s|a\s|esse|este|essa|esta)/.test(
        f
      )
    )
      continue;
    const flags = readFlags(sentences[i].text, f);
    if (flags.ignorePrerequisites === undefined) continue;
    let j = i - 1;
    let applied = 0;
    while (j >= 0 && applied < 3) {
      if (perSentence[j].length === 0) {
        if (applied > 0) break;
        j -= 1;
        continue;
      }
      for (const g of perSentence[j]) {
        if (g.grant.ignorePrerequisites === undefined)
          g.grant.ignorePrerequisites = flags.ignorePrerequisites;
      }
      applied += 1;
      j -= 1;
    }
  }
  return { grants: work.grants, excluded: work.excluded };
}
