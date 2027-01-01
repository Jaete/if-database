import 'dotenv/config';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import { DOMAIN_NAMES } from '../db/l10n/domains';
import {
  findDeityPost,
  parseDeityPost,
  parseDeitySummary,
  topicMessages,
  type IDeityPost,
} from '../services/deityTopic.service';
import { getDeityBySlug, saveImportedDeity } from '../services/deity.service';
import {
  getAllDomains,
  syncCanonicalDomains,
} from '../services/domain.service';
import { fetchTopicHtml } from '../services/forumSheet.service';

/**
 * Imports the deities of the forum topic. Dry run unless `--apply`, which also
 * creates the canonical domains and needs to be told which deities to write.
 *
 *   npx tsx ./scripts/importDeities.ts
 *   npx tsx ./scripts/importDeities.ts --only=bahamut --apply
 *   npx tsx ./scripts/importDeities.ts --all --apply
 *
 * Records edited after the import, or with an approved Divine Trait, are kept
 * and reported; `--force` overwrites them.
 */

const TOPIC = 'https://isekaifantasy.forumbrasil.net';
const PAGE_SIZE = 25;
const MAX_PAGES = 5;

async function readTopic(): Promise<IDeityPost[]> {
  const posts = new Map<number, IDeityPost>();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const offset = page ? `p${page * PAGE_SIZE}` : '';
    const found = topicMessages(
      await fetchTopicHtml(`${TOPIC}/t72${offset}-deuses`)
    ).filter((post) => !posts.has(post.id));
    found.forEach((post) => posts.set(post.id, post));
    if (found.length < PAGE_SIZE - 1) break;
  }
  return [...posts.values()];
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const all = args.includes('--all');
  const force = args.includes('--force');
  const only = args
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',');
  if (apply && !all && !only) {
    throw new Error('Com --apply, diga o que gravar: --only=<slug> ou --all.');
  }

  const posts = await readTopic();
  const summary = posts.flatMap((post) => parseDeitySummary(post.content));
  if (summary.length === 0)
    throw new Error('Sumário do tópico não encontrado.');

  const parsed = summary.flatMap((entry) => {
    const post = findDeityPost(entry, posts);
    if (!post) {
      console.log(`✗ ${entry.name}: post não encontrado`);
      return [];
    }
    if (post.id !== entry.postId) {
      console.log(
        `⚠ ${entry.name}: o link do sumário aponta para o post ` +
          `${entry.postId}; usado o ${post.id}`
      );
    }
    return [parseDeityPost(post, entry.category)];
  });

  console.log(
    `${summary.length} divindades no sumário, ${parsed.length} lidas\n`
  );
  for (const { deity, missing, warnings } of parsed) {
    console.log(
      `${deity.name} (${deity.slug}, ${deity.category}): ` +
        `${deity.sections.length} seções, ${deity.domains.length} domínios, ` +
        `${deity.favoriteWeapons.length} arma(s)`
    );
    if (missing.length) console.log(`    faltando: ${missing.join(', ')}`);
    for (const warning of warnings) console.log(`    ⚠ ${warning}`);
  }

  const selected = parsed.filter(
    ({ deity }) => all || only?.includes(deity.slug)
  );
  const unknown = (only ?? []).filter(
    (slug) => !parsed.some(({ deity }) => deity.slug === slug)
  );
  if (unknown.length) {
    throw new Error(`Divindade não encontrada: ${unknown.join(', ')}`);
  }

  await mongoose.connect(getConnectionString());
  if (apply) {
    const domains = await syncCanonicalDomains();
    console.log(
      `\nDomínios: ${domains.created} criados, ${domains.updated} corrigidos, ` +
        `${(await getAllDomains()).length} no banco`
    );
  } else {
    console.log(`\nPrévia (${DOMAIN_NAMES.length} domínios canônicos):`);
  }
  const tally: Record<string, number> = {};
  for (const { deity } of apply ? selected : parsed) {
    const { result, reason } = await saveImportedDeity(deity, {
      force,
      dryRun: !apply,
    });
    tally[result] = (tally[result] ?? 0) + 1;
    console.log(`${deity.name}: ${result}${reason ? ` (${reason})` : ''}`);
    if (!apply) continue;
    const saved = await getDeityBySlug(deity.slug);
    console.log(
      `    no banco: ${saved?.sections.length} seções, ` +
        `traço "${saved?.divineTrait?.name}", domínios ` +
        `${saved?.domains.map((d) => d.slug ?? `?${d.label}`).join(', ')}`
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
