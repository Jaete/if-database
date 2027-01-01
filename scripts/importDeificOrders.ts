import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import Domain from '../db/domains/domains';
import { DOMAIN_ALIASES, resolveDomain } from '../db/l10n/domains';
import { ORDER_SHARED_RULES } from '../lib/pantheon/orderRules';
import { parseOrdersDocument } from '../services/deificOrderDoc.service';
import {
  getDeificOrderByDeity,
  saveImportedOrder,
} from '../services/deificOrder.service';
import { getAllDeities } from '../services/deity.service';
import { syncCanonicalDomains } from '../services/domain.service';
import { linkGrantedSpells } from '../services/grantedSpellLink.service';

/**
 * Imports the Deific Orders of the narrator's document. Dry run unless
 * `--apply`, which also renames domains stored under an old name and needs to
 * be told which orders to write (by deity slug).
 *
 *   npx tsx ./scripts/importDeificOrders.ts
 *   npx tsx ./scripts/importDeificOrders.ts --only=bahamut --apply
 *   npx tsx ./scripts/importDeificOrders.ts --all --apply
 *
 * Orders edited after the import are kept and reported; `--force` overwrites.
 */

const FILE =
  'novas-classes/IF_2.0_F07_Clerigo_Ordens_Deificas_32_Proposta_v1.0.md';

const option = (args: string[], name: string): string | undefined =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const all = args.includes('--all');
  const force = args.includes('--force');
  const only = option(args, 'only')?.split(',');
  if (apply && !all && !only) {
    throw new Error('Com --apply, diga o que gravar: --only=<slug> ou --all.');
  }

  const { sharedRules, orders } = parseOrdersDocument(
    readFileSync(option(args, 'file') ?? FILE, 'utf8')
  );
  const unknown = (only ?? []).filter(
    (slug) => !orders.some(({ order }) => order.deitySlug === slug)
  );
  if (unknown.length) {
    throw new Error(`Ordem não encontrada: ${unknown.join(', ')}`);
  }

  await mongoose.connect(getConnectionString());
  const unresolved = await linkGrantedSpells(
    orders.map(({ order, deityName }) => ({
      owner: deityName,
      spells: order.grantedSpells,
    }))
  );
  const deities = new Map((await getAllDeities()).map((d) => [d.slug, d]));

  console.log(`${orders.length} Ordens no documento\n`);
  for (const { order, deityName, domains, weapons, warnings } of orders) {
    const deity = deities.get(order.deitySlug);
    const linked = order.grantedSpells.filter((s) => s.spellSlug).length;
    console.log(
      `${order.name} — ${deityName} (${order.deitySlug}): ` +
        `${order.affinity}, ${order.levelOneAbility?.name}, ` +
        `${order.aspects[0]?.name}, magias vinculadas ` +
        `${linked}/${order.grantedSpells.length}`
    );
    for (const warning of warnings) console.log(`    ⚠ ${warning}`);
    const strange = domains.filter((d) => !resolveDomain(d));
    if (strange.length) {
      console.log(`    ⚠ domínio sem registro: ${strange.join(', ')}`);
    }
    if (!deity) {
      console.log('    divindade ainda não cadastrada');
      continue;
    }
    const slugs = (list: string[]) =>
      list.map((d) => resolveDomain(d)?.slug ?? d).sort();
    if (
      !isDeepStrictEqual(
        slugs(domains),
        slugs(deity.domains.map((d) => d.label))
      )
    ) {
      console.log(
        `    ⚠ domínios diferem da divindade: ${domains.join(', ')} | ` +
          deity.domains.map((d) => d.label).join(', ')
      );
    }
    if (
      !isDeepStrictEqual([...weapons].sort(), [...deity.favoriteWeapons].sort())
    ) {
      console.log(
        `    ⚠ armas diferem da divindade: ${weapons.join(', ')} | ` +
          deity.favoriteWeapons.join(', ')
      );
    }
  }

  console.log(`\nMagias sem vínculo ou não publicadas: ${unresolved.length}`);
  for (const line of unresolved) console.log(`    ${line}`);
  if (!isDeepStrictEqual(sharedRules, [...ORDER_SHARED_RULES])) {
    console.log(
      '\n⚠ As regras compartilhadas do documento diferem de ' +
        'lib/pantheon/orderRules.ts.'
    );
  }
  const renames = await Domain.find({
    slug: { $in: Object.keys(DOMAIN_ALIASES) },
  }).lean<{ slug: string }[]>();
  if (renames.length) {
    console.log(
      `\nDomínios a renomear: ${renames.map((d) => d.slug).join(', ')}`
    );
  }

  if (apply) {
    const synced = await syncCanonicalDomains();
    console.log(
      `\nDomínios: ${synced.created} criados, ${synced.updated} corrigidos, ` +
        `${await Domain.countDocuments()} no banco`
    );
  } else {
    console.log('\nPrévia:');
  }
  const tally: Record<string, number> = {};
  for (const { order } of orders) {
    if (apply && !all && !only?.includes(order.deitySlug)) continue;
    if (!deities.has(order.deitySlug)) {
      console.log(`${order.name}: pulada, divindade não cadastrada`);
      continue;
    }
    const { result, reason } = await saveImportedOrder(order, {
      force,
      dryRun: !apply,
    });
    tally[result] = (tally[result] ?? 0) + 1;
    console.log(`${order.name}: ${result}${reason ? ` (${reason})` : ''}`);
    if (!apply) continue;
    const saved = await getDeificOrderByDeity(order.deitySlug);
    console.log(
      '    no banco: ' +
        saved?.grantedSpells
          .map((s) => `${s.name}${s.spellSlug ? '' : ' (sem vínculo)'}`)
          .join('; ')
    );
  }
  console.log(`\n${JSON.stringify(tally)}`);
  if (!apply) {
    console.log('Nada gravado. Rode com --only=<slug> --apply para gravar.');
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
