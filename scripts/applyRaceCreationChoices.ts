import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB } from '../lib/db';
import RaceModel from '../db/races/races';
import type { IRaceLineage, IRaceTrait } from '../db/races/race.d';
import { patchTraits, type IProfileChoices } from '../lib/raceDoc/choices';
import {
  LEGACY_FAMILY_LINE_EXAMPLES,
  RACE_CREATION_CHOICES,
} from './data/raceCreationChoices';

/**
 * Aplica no BANCO as escolhas de criação das raças 2.0
 * (scripts/data/raceCreationChoices.ts, a mesma tabela que o importador lê).
 * Só toca nos campos da tabela: concessões, sugestões de linhagem familiar,
 * slug das linhagens, `meta.choice`/`meta.status`/`options` das habilidades
 * listadas e o texto de aptidão das evoluções listadas.
 *
 * Dry-run por padrão (mostra antes/depois); idempotente: só grava o que difere.
 *
 *   npx tsx ./scripts/applyRaceCreationChoices.ts           # simulação
 *   npx tsx ./scripts/applyRaceCreationChoices.ts --apply   # grava
 */

type TProfile = {
  slug: string;
  name?: string;
  creationGrants?: string;
  familyLineExamples?: string[];
  abilityScoreIncrease?: string;
  traits?: IRaceTrait[];
};
type TRace = TProfile & {
  _id: unknown;
  managed?: boolean;
  lineages?: IRaceLineage[];
  subraces?: TProfile[];
  evolutions?: TProfile[];
};

const json = (v: unknown) => JSON.stringify(v ?? null);
const short = (v: unknown) => {
  const text = json(v);
  return text.length > 110 ? `${text.slice(0, 107)}…` : text;
};

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  let changes = 0;
  let missing = 0;

  const report = (
    label: string,
    before: unknown,
    after: unknown,
    set: Record<string, unknown>,
    path: string
  ) => {
    if (json(before) === json(after)) return;
    changes += 1;
    console.log(
      `  ~ ${label}\n      antes:  ${short(before)}\n      depois: ${short(after)}`
    );
    set[path] = after;
  };

  /** Os campos de um perfil (raça, sub-raça ou evolução). */
  const profile = (
    where: string,
    path: string,
    doc: TProfile,
    want: IProfileChoices,
    set: Record<string, unknown>
  ) => {
    for (const field of [
      'creationGrants',
      'familyLineExamples',
      'abilityScoreIncrease',
    ] as const) {
      if (want[field] === undefined) continue;
      report(
        `${where}.${field}`,
        doc[field],
        want[field],
        set,
        path ? `${path}.${field}` : field
      );
    }
    if (!want.traits) return;
    const { traits, missing: absent } = patchTraits(doc.traits, want.traits);
    for (const name of absent) {
      missing += 1;
      console.log(`  ✗ ${where}: habilidade "${name}" NÃO encontrada.`);
    }
    traits.forEach((trait, i) => {
      const old = doc.traits?.[i];
      const tpath = `${path ? `${path}.` : ''}traits.${i}`;
      report(
        `${where}.${trait.name}.meta`,
        old?.meta,
        trait.meta,
        set,
        `${tpath}.meta`
      );
      report(
        `${where}.${trait.name}.options`,
        old?.options?.map((o) => ({
          name: o.name,
          description: o.description,
        })),
        trait.options?.map((o) => ({
          name: o.name,
          description: o.description,
        })),
        set,
        `${tpath}.options`
      );
    });
  };

  for (const [slug, want] of Object.entries(RACE_CREATION_CHOICES)) {
    const race = await RaceModel.findOne({ slug }).lean<TRace>();
    if (!race) {
      missing += 1;
      console.log(`\n✗ raça "${slug}" não existe no banco.`);
      continue;
    }
    console.log(`\n${race.name ?? slug} (${slug})`);
    const set: Record<string, unknown> = {};
    profile(slug, '', race, want, set);

    if (want.lineageSlugs) {
      for (const [name, lineageSlug] of Object.entries(want.lineageSlugs)) {
        const at = race.lineages?.findIndex((l) => l.name === name) ?? -1;
        if (at === -1) {
          missing += 1;
          console.log(`  ✗ linhagem "${name}" NÃO encontrada.`);
          continue;
        }
        report(
          `linhagem ${name}.slug`,
          race.lineages?.[at].slug,
          lineageSlug,
          set,
          `lineages.${at}.slug`
        );
      }
    }
    for (const [subSlug, own] of Object.entries(want.subraces ?? {})) {
      const at = race.subraces?.findIndex((s) => s.slug === subSlug) ?? -1;
      if (at === -1) {
        missing += 1;
        console.log(`  ✗ sub-raça "${subSlug}" NÃO encontrada.`);
        continue;
      }
      profile(
        `${slug}/${subSlug}`,
        `subraces.${at}`,
        race.subraces![at],
        own,
        set
      );
    }
    for (const [evoSlug, own] of Object.entries(want.evolutions ?? {})) {
      const at = race.evolutions?.findIndex((e) => e.slug === evoSlug) ?? -1;
      if (at === -1) {
        missing += 1;
        console.log(`  ✗ evolução "${evoSlug}" NÃO encontrada.`);
        continue;
      }
      profile(
        `${slug}/${evoSlug}`,
        `evolutions.${at}`,
        race.evolutions![at],
        own,
        set
      );
    }

    if (Object.keys(set).length === 0) {
      console.log('  = já está certo');
    } else if (apply) {
      await RaceModel.updateOne({ _id: race._id }, { $set: set });
      console.log(`  ✓ gravado (${Object.keys(set).length} campo(s))`);
    }
  }

  // Raças antigas: só `familyLineExamples`, o resto fica intacto.
  console.log('\nRaças antigas (só linhagem familiar)');
  for (const item of LEGACY_FAMILY_LINE_EXAMPLES) {
    const race = await RaceModel.findOne({ slug: item.race }).lean<TRace>();
    if (!race) {
      missing += 1;
      console.log(`  ✗ raça "${item.race}" não existe no banco.`);
      continue;
    }
    const set: Record<string, unknown> = {};
    if (item.subrace) {
      const at = race.subraces?.findIndex((s) => s.slug === item.subrace) ?? -1;
      if (at === -1) {
        missing += 1;
        console.log(
          `  ✗ sub-raça "${item.race}/${item.subrace}" NÃO encontrada.`
        );
        continue;
      }
      report(
        `${item.race}/${item.subrace}.familyLineExamples`,
        race.subraces![at].familyLineExamples,
        item.examples,
        set,
        `subraces.${at}.familyLineExamples`
      );
    } else {
      report(
        `${item.race}.familyLineExamples`,
        race.familyLineExamples,
        item.examples,
        set,
        'familyLineExamples'
      );
    }
    if (Object.keys(set).length > 0 && apply) {
      await RaceModel.updateOne({ _id: race._id }, { $set: set });
      console.log('  ✓ gravado');
    }
  }

  console.log(
    `\n${changes} campo(s) a mudar · ${missing} item(ns) não encontrado(s)`
  );
  console.log(
    apply
      ? 'Gravação concluída.'
      : 'Simulação: nada gravado. Use --apply para gravar.'
  );
  process.exit(missing > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
