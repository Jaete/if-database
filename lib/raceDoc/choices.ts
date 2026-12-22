/**
 * Escolhas de criação das raças 2.0: o que cada raça, sub-raça ou evolução
 * concede/pergunta na criação do personagem.
 *
 * Duas fontes dão o mesmo resultado (`IRaceChoices`): a tabela de dados do
 * importador de linha de comando e a seção opcional "Escolhas de criação"
 * do documento (`choicesFromTables`).
 *
 * `creationGrants` segue a notação de lib/raceRules.ts (`parseCreationGrants`):
 *   pericias:N(A|B|C)=Rótulo   — N perícias de uma lista fechada
 *   versatil:N(A|ferramenta)=… — perícia da lista OU um tipo (ferramenta, instrumento, idioma)
 *   fixa:Perícia=Rótulo        — perícia concedida, sem escolha
 *     +expertise               — a característica dá Especialização
 *     +duplicada               — Especialização se já vier de outra fonte
 */

import type { IRaceTrait, IRaceTraitTable } from '../../db/races/race.d';
import { parseCreationGrants } from '../raceRules';
import { fold, RACE_DOC_LIMITS } from './text';

export interface IChoiceOption {
  name: string;
  description: string;
}

/** Ajuste de uma habilidade já lida pelo parser (casada pelo nome). */
export interface ITraitPatch {
  name: string;
  /** `meta.choice`: "Criação do personagem" faz a escolha virar pendência. */
  choice?: string;
  /** `meta.status`: regra ainda não fechada nos documentos. */
  status?: 'pending';
  options?: IChoiceOption[];
}

export interface IProfileChoices {
  creationGrants?: string;
  /** Sugestões de linhagem familiar (não limitam o jogador). */
  familyLineExamples?: string[];
  /** Só evoluções: texto de aptidão que o parser não deriva. */
  abilityScoreIncrease?: string;
  traits?: ITraitPatch[];
}

export interface IRaceChoices extends IProfileChoices {
  /** Linhagens da raça: o nome do documento → slug estável. */
  lineageSlugs?: Record<string, string>;
  subraces?: Record<string, IProfileChoices>;
  evolutions?: Record<string, IProfileChoices>;
}

export const CREATION_CHOICE = 'Criação do personagem';

/**
 * Aplica os ajustes de habilidade (por nome) e devolve as habilidades novas e
 * os nomes que não casaram. Só `meta.choice`, `meta.status` e `options` mudam;
 * o resto da habilidade (texto, tabela, demais metadados) fica como está.
 */
export function patchTraits(
  traits: IRaceTrait[] | undefined,
  patches: ITraitPatch[] | undefined
): { traits: IRaceTrait[]; missing: string[] } {
  const list = traits ?? [];
  const missing: string[] = [];
  const next = list.map((t) => ({ ...t }));
  for (const patch of patches ?? []) {
    const at = next.findIndex((t) => fold(t.name) === fold(patch.name));
    if (at === -1) {
      missing.push(patch.name);
      continue;
    }
    const trait = next[at];
    const meta = { ...(trait.meta ?? {}) };
    if (patch.choice) meta.choice = patch.choice;
    if (patch.status) meta.status = patch.status;
    next[at] = {
      ...trait,
      ...(Object.keys(meta).length ? { meta } : {}),
      ...(patch.options
        ? { options: patch.options.map((o) => ({ ...o })) }
        : {}),
    };
  }
  return { traits: next, missing };
}

/** A block the choices table can point at ("Raça", "Sub-raça X", "Evolução X"). */
export interface IChoiceTarget {
  kind: 'race' | 'sub' | 'evo';
  /** Key of `subraces`/`evolutions` in `IRaceChoices` (the final slug). */
  key: string;
  traitNames: string[];
}

interface ICtx {
  /** Resolves the "Onde" cell; undefined when no such block exists. */
  resolve: (where: string) => IChoiceTarget | undefined;
  error: (message: string, line?: number) => void;
}

const splitOptions = (cell: string) =>
  cell
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Converts the rows of the "Escolhas de criação" tables (`| Onde | Habilidade |
 * Tipo | Opções |`) into `IRaceChoices`. Every invalid row is reported as an
 * error; none is dropped silently.
 */
export function choicesFromTables(
  tables: IRaceTraitTable[],
  ctx: ICtx
): IRaceChoices {
  const out: IRaceChoices = {};
  const grants = new Map<string, string[]>();
  const profileOf = (t: IChoiceTarget): IProfileChoices => {
    if (t.kind === 'race') return out;
    const bucket = (
      t.kind === 'sub' ? (out.subraces ??= {}) : (out.evolutions ??= {})
    ) as Record<string, IProfileChoices>;
    return (bucket[t.key] ??= {});
  };

  for (const table of tables) {
    for (const row of table.rows) {
      const [where = '', trait = '', rawType = '', cell = ''] = row;
      if (!where && !trait && !rawType) continue;
      const label = `Escolhas de criação, linha "${where} / ${trait}"`;
      const fail = (message: string) => ctx.error(`${label}: ${message}`);
      const limit = RACE_DOC_LIMITS.choiceCell;
      if (cell.length > limit) {
        fail(
          `a coluna Opções passa de ${limit} caracteres; encurte as descrições.`
        );
        continue;
      }
      const target = ctx.resolve(where);
      if (!target) {
        fail(
          `"Onde" deve ser "Raça", "Sub-raça <Nome>" ou "Evolução <Nome>" de um bloco que existe no documento.`
        );
        continue;
      }
      if (!trait) {
        fail('falta o nome da habilidade.');
        continue;
      }
      if (!target.traitNames.some((n) => fold(n) === fold(trait))) {
        fail(`a habilidade "${trait}" não existe nesse bloco; confira o nome.`);
        continue;
      }
      const profile = profileOf(target);
      const type = fold(rawType);
      const addGrant = (entry: string) => {
        const ok = parseCreationGrants(entry);
        if (ok.length !== 1 || ok[0].label !== trait) {
          fail(
            `não consegui montar a concessão "${entry}"; evite vírgulas, "=", "+" e parênteses nos nomes.`
          );
          return;
        }
        const k = `${target.kind}:${target.key}`;
        grants.set(k, [...(grants.get(k) ?? []), entry]);
        profile.creationGrants = grants.get(k)?.join(', ');
      };

      let m: RegExpExecArray | null;
      if (type === 'opcao') {
        const options = splitOptions(cell).map((o) => {
          const [name, ...rest] = o.split(/\s+[—–-]\s+/);
          return { name: name.trim(), description: rest.join(' — ').trim() };
        });
        if (options.length < 2 || options.some((o) => !o.name)) {
          fail(
            'uma escolha precisa de pelo menos duas opções no formato "Nome — descrição", separadas por ";".'
          );
          continue;
        }
        (profile.traits ??= []).push({
          name: trait,
          choice: CREATION_CHOICE,
          options,
        });
      } else if (
        (m = /^(pericias?|versatil|versateis)\s*\(\s*(\d{1,2})\s*\)$/.exec(
          type
        ))
      ) {
        const kind = m[1].startsWith('pericia') ? 'pericias' : 'versatil';
        const n = Number(m[2]);
        if (n <= 0) {
          fail('a quantidade deve ser maior que zero.');
          continue;
        }
        const only = splitOptions(cell.replace(/\s*\|\s*/g, ';'));
        addGrant(
          `${kind}:${n}${only.length ? `(${only.join('|')})` : ''}=${trait}`
        );
      } else if (type.startsWith('pericia fixa')) {
        const skill = cell.trim();
        if (!skill) {
          fail('informe a perícia na coluna Opções.');
          continue;
        }
        const suffix = /duplicad/.test(type)
          ? '+duplicada'
          : /especializ/.test(type)
            ? '+expertise'
            : '';
        addGrant(`fixa:${skill}${suffix}=${trait}`);
      } else if (type === 'pendente') {
        (profile.traits ??= []).push({ name: trait, status: 'pending' });
      } else {
        fail(
          `o tipo "${rawType}" não é reconhecido. Use Opção, Perícias (N), Versátil (N), Perícia fixa, Perícia fixa com Especialização, Perícia fixa (Especialização se duplicada) ou Pendente.`
        );
      }
    }
  }
  return out;
}

/** Every `creationGrants` of the choices must be fully understood. */
export function grantProblems(grants: string | undefined): string | undefined {
  if (!grants) return undefined;
  const parts = grants.split(',').filter((p) => p.trim());
  const parsed = parseCreationGrants(grants);
  if (parsed.length === parts.length) return undefined;
  const bad = parts.filter((p) => parseCreationGrants(p).length === 0);
  return bad.join(', ') || grants;
}
