import 'dotenv/config';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import Domain from '../db/domains/domains';
import type IDomain from '../db/domains/domain';
import { DOMAIN_NAMES, domainSlug } from '../db/l10n/domains';
import { parseDomainCatalog } from '../services/domainCatalogDoc.service';
import {
  saveImportedDomain,
  syncCanonicalDomains,
} from '../services/domain.service';
import { linkGrantedSpells } from '../services/grantedSpellLink.service';

/**
 * Imports the powers and granted spells of the narrator's domain catalog. Dry
 * run unless `--apply`, which needs to be told which domains to write.
 *
 *   npx tsx ./scripts/importDomainCatalog.ts
 *   npx tsx ./scripts/importDomainCatalog.ts --only=ar,terra --apply
 *   npx tsx ./scripts/importDomainCatalog.ts --all --apply
 *
 * Domains edited after the import are kept and reported; `--force` overwrites.
 */

const FILE =
  'novas-classes/IF_2.0_F07_Clerigo_Catalogo_Dominios_Divinos_v1.0.md';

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

  const { domains, unknown } = parseDomainCatalog(
    readFileSync(option(args, 'file') ?? FILE, 'utf8')
  );
  const missingOnly = (only ?? []).filter(
    (slug) => !domains.some(({ domain }) => domain.slug === slug)
  );
  if (missingOnly.length) {
    throw new Error(`Domínio não encontrado: ${missingOnly.join(', ')}`);
  }

  await mongoose.connect(getConnectionString());
  const unresolved = await linkGrantedSpells(
    domains.map(({ domain }) => ({
      owner: domain.name,
      spells: domain.grantedSpells ?? [],
    }))
  );

  console.log(`${domains.length} domínios no catálogo\n`);
  for (const { domain, writtenName, warnings } of domains) {
    const spells = domain.grantedSpells ?? [];
    console.log(
      `${domain.name}` +
        (writtenName === domain.name ? '' : ` (escrito "${writtenName}")`) +
        `: ${domain.powers?.map((p) => p.name).join(', ')}; magias ` +
        `vinculadas ${spells.filter((s) => s.spellSlug).length}/${spells.length}`
    );
    for (const warning of warnings) console.log(`    ⚠ ${warning}`);
  }
  if (unknown.length) {
    console.log(`\n⚠ Sem domínio canônico: ${unknown.join(', ')}`);
  }
  const absent = DOMAIN_NAMES.filter(
    (name) => !domains.some(({ domain }) => domain.slug === domainSlug(name))
  );
  if (absent.length) {
    console.log(`\n⚠ Fora do catálogo: ${absent.join(', ')}`);
  }
  console.log(`\nMagias sem vínculo ou não publicadas: ${unresolved.length}`);
  for (const line of unresolved) console.log(`    ${line}`);

  if (apply) {
    const synced = await syncCanonicalDomains();
    console.log(
      `\nDomínios: ${synced.created} criados, ${synced.updated} corrigidos`
    );
  } else {
    console.log('\nPrévia:');
  }
  const tally: Record<string, number> = {};
  for (const { domain } of domains) {
    if (only && !only.includes(domain.slug)) continue;
    const { result, reason } = await saveImportedDomain(domain, {
      force,
      dryRun: !apply,
    });
    tally[result] = (tally[result] ?? 0) + 1;
    console.log(`${domain.name}: ${result}${reason ? ` (${reason})` : ''}`);
  }
  console.log(`\n${JSON.stringify(tally)}`);

  if (apply) {
    const saved = await Domain.find().lean<IDomain[]>();
    const spells = saved.flatMap((d) => d.grantedSpells ?? []);
    console.log(
      `No banco: ${saved.length} domínios, ` +
        `${saved.filter((d) => d.powers?.length === 2).length} com os 2 ` +
        `poderes, ${spells.length} magias, ` +
        `${spells.filter((s) => s.spellSlug).length} vinculadas`
    );
  } else {
    console.log('Nada gravado. Rode com --all --apply para gravar.');
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
