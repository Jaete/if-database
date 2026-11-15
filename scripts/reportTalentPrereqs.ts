/**
 * Relatório de pré-requisitos de talento, só leitura (não grava no banco):
 * para cada talento (de classe, geral) com pré-requisito de TALENTO, onde cada
 * nome exigido foi encontrado, ou NÃO ENCONTRADO com os nomes mais parecidos.
 * Separa também o que não é talento nem nível (atributo, perícia…).
 * Escreve `talentos-prereqs.md` na raiz. Roda com `npm run report:talentprereqs`.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { connectDB } from '../lib/db';
import type ICharacterClass from '../db/classes/class.d';
import type ITalentDoc from '../db/talents/talent.d';
import {
  buildKnownTalentNames,
  nameTokens,
  parseTalentRequirement,
  talentNameKey,
} from '../lib/talentLock';
import {
  classNameVariants,
  talentRequirementText,
} from '../lib/talentRequirement';

type Where = string;

const similarity = (a: string, b: string) => {
  const ta = new Set(nameTokens(a));
  const tb = new Set(nameTokens(b));
  const common = [...ta].filter((t) => tb.has(t)).length;
  const union = new Set([...ta, ...tb]).size || 1;
  const ka = talentNameKey(a);
  const kb = talentNameKey(b);
  const sub = ka && kb && (ka.includes(kb) || kb.includes(ka)) ? 0.5 : 0;
  return common / union + sub;
};

// "talento de artilharia Passo do X" → "Passo do X" (melhor palpite: tira o
// que vem antes do nome para pesquisar parecidos).
const guessName = (piece: string) =>
  piece
    .replace(/^.*?\btalentos?\b/i, '')
    .replace(/\s+antes de\b.*$/i, '')
    .trim()
    .replace(/^ou\s+\S+(?:\s+de\s+classe)?\s+/i, '')
    .replace(/^(?:de|do|da)\s+\S+\s+(?=\S+\s+\S)/i, '')
    .replace(/^(?:avançados?|temporal|de\s+\S+)\s+(?=\S)/i, '');

async function main() {
  await connectDB();
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Talent } = await import('../db/talents/talents');
  const classes = await Cls.find({})
    .select('name slug aliases talents features archetypes')
    .sort({ name: 1 })
    .lean<ICharacterClass[]>();
  const general = await Talent.find({})
    .select('name category prerequisites')
    .sort({ category: 1, name: 1 })
    .lean<ITalentDoc[]>();

  // Onde cada nome existe: talento (classe/geral) ou característica.
  const talentAt = new Map<string, Where[]>();
  const featureAt = new Map<string, Where[]>();
  const add = (m: Map<string, Where[]>, name: string, where: Where) => {
    const key = talentNameKey(name);
    if (key) m.set(key, [...(m.get(key) ?? []), where]);
    const tail = name.includes(':')
      ? talentNameKey(name.split(':').pop()!)
      : '';
    if (tail) m.set(tail, [...(m.get(tail) ?? []), where]);
  };
  const allTalentNames: string[] = [];
  const featureNames: string[] = [];
  for (const c of classes) {
    for (const t of c.talents ?? []) {
      add(talentAt, t.name, `talento da classe ${c.name}`);
      allTalentNames.push(t.name);
    }
    for (const f of c.features ?? []) {
      add(featureAt, f.name, `característica da classe ${c.name}`);
      featureNames.push(f.name);
    }
    for (const a of c.archetypes ?? []) {
      for (const f of a.features ?? []) {
        add(featureAt, f.name, `habilidade do arquétipo ${a.name} (${c.name})`);
        featureNames.push(f.name);
      }
    }
  }
  for (const t of general) {
    add(talentAt, t.name, `talento geral (${t.category ?? 'sem categoria'})`);
    allTalentNames.push(t.name);
  }
  const known = buildKnownTalentNames(allTalentNames);

  const out: string[] = [];
  let withTalentReq = 0;
  let resolved = 0;
  let notFound = 0;

  const describeName = (name: string, own?: string) => {
    const places = talentAt.get(talentNameKey(name)) ?? [];
    const mine = own ? places.filter((p) => p.includes(own)) : [];
    const ordered = [
      ...mine,
      ...places.filter((p) => p.startsWith('talento geral')),
      ...places,
    ];
    return `**${name}** → ${[...new Set(ordered)].join('; ')}`;
  };

  const section = (
    title: string,
    rows: { name: string; text: string }[],
    names: string | readonly string[],
    own?: string
  ) => {
    const lines: string[] = [];
    const others: string[] = [];
    for (const row of rows) {
      const parsed = parseTalentRequirement(row.text, known, names);
      const hasTalent = parsed.groups.length > 0 || parsed.unresolved.length;
      for (const o of parsed.other) others.push(`- ${row.name}: ${o}`);
      if (!hasTalent) continue;
      withTalentReq += 1;
      lines.push(`### ${row.name}`, '', `Pré-requisito: \`${row.text}\``, '');
      for (const group of parsed.groups) {
        resolved += group.length;
        lines.push(
          group.length > 1
            ? `- um destes: ${group.map((n) => describeName(n, own)).join(' ou ')}`
            : `- ${describeName(group[0], own)}`
        );
      }
      for (const piece of parsed.unresolved) {
        notFound += 1;
        const guess = guessName(piece);
        const pool = [...new Set([...allTalentNames, ...featureNames])];
        const near = pool
          .map((n) => ({ n, s: similarity(guess, n) }))
          .filter((x) => x.s > 0.3)
          .sort((a, b) => b.s - a.s)
          .slice(0, 4)
          .map((x) => {
            const k = talentNameKey(x.n);
            const place = talentAt.get(k)?.[0] ?? featureAt.get(k)?.[0];
            return `${x.n} (${place})`;
          });
        const asFeature = featureAt.get(talentNameKey(guess));
        lines.push(
          `- **NÃO ENCONTRADO**: \`${piece}\` (nome lido: "${guess}")` +
            (asFeature
              ? ` — existe, mas como ${asFeature.join('; ')}, não como talento`
              : '') +
            (near.length ? ` — parecidos: ${near.join(', ')}` : '')
        );
      }
      lines.push('');
    }
    out.push(`## ${title}`, '');
    out.push(
      lines.length
        ? lines.join('\n')
        : '_Nenhum talento com pré-requisito de talento._',
      ''
    );
    if (others.length) {
      out.push(
        `**Outros requisitos (atributo, perícia, característica… só informam, não travam):**`,
        '',
        ...others,
        ''
      );
    }
  };

  for (const c of classes) {
    const rows = (c.talents ?? []).flatMap((t) => {
      const text = talentRequirementText(t);
      return text ? [{ name: t.name, text }] : [];
    });
    section(
      `Classe: ${c.name}`,
      rows,
      classNameVariants(c.name, c.aliases),
      c.name
    );
  }
  section(
    'Talentos gerais',
    general.flatMap((t) =>
      t.prerequisites
        ? [{ name: `${t.name} (${t.category ?? '—'})`, text: t.prerequisites }]
        : []
    ),
    []
  );
  out.push(
    '## Raça',
    '',
    '_As raças não têm talentos próprios: concedem um talento GERAL na criação (e ele cai na seção de talentos gerais acima)._',
    ''
  );

  const head = [
    '# Pré-requisitos de talento: validação',
    '',
    `Gerado por \`scripts/reportTalentPrereqs.ts\` (somente leitura).`,
    '',
    `- Talentos com pré-requisito de talento: **${withTalentReq}**`,
    `- Nomes exigidos resolvidos: **${resolved}**`,
    `- Nomes NÃO ENCONTRADOS: **${notFound}**`,
    '',
    'Regra da ficha: nome encontrado trava o talento até a ficha ter o exigido; nome não encontrado NÃO trava (só mostra o texto).',
    '',
  ];
  writeFileSync('talentos-prereqs.md', [...head, ...out].join('\n'));
  console.log(
    `talentos-prereqs.md: ${withTalentReq} talentos · ${resolved} resolvidos · ${notFound} não encontrados`
  );
  process.exit(0);
}

main();
