import Domain from '../db/domains/domains';
import type IDomain from '../db/domains/domain';
import Deity from '../db/deities/deities';
import { DOMAIN_ALIASES, DOMAIN_NAMES, domainSlug } from '../db/l10n/domains';
import {
  saveImported,
  type IImportOptions,
  type IImportResult,
} from './importGuard';

/**
 * Identity only: powers are served on published-kit sheets that hold the domain
 * (see `loadSheetDevotion`), spells are not released yet.
 */
export async function getAllDomains() {
  return Domain.find()
    .sort({ name: 1 })
    .select('slug name createdAt updatedAt')
    .lean<IDomain[]>();
}

/** Writes a catalog entry, keeping records edited after the import. */
export async function saveImportedDomain(
  domain: IDomain,
  options: IImportOptions = {}
): Promise<IImportResult> {
  const stored = await Domain.findOne({ slug: domain.slug }).lean<IDomain>();
  // A record that only holds its identity has nothing to lose.
  const bare =
    stored &&
    stored.name === domain.name &&
    !stored.importHash &&
    !stored.description &&
    !stored.powers?.length &&
    !stored.grantedSpells?.length;
  return saveImported(
    Domain,
    { slug: domain.slug },
    domain,
    bare ? { ...options, force: true } : options
  );
}

/** Moves records and deity links stored under an alias to the canonical slug. */
async function renameAliasedDomains() {
  let renamed = 0;
  for (const [alias, slug] of Object.entries(DOMAIN_ALIASES)) {
    if (await Domain.exists({ slug: alias })) {
      // Never two records of the same domain, unless both would lose content.
      if (await Domain.exists({ slug })) {
        const { deletedCount } = await Domain.deleteOne({
          slug: alias,
          'powers.0': { $exists: false },
          'grantedSpells.0': { $exists: false },
        });
        renamed += deletedCount;
      } else {
        await Domain.updateOne({ slug: alias }, { $set: { slug } });
        renamed += 1;
      }
    }
    await Deity.updateMany(
      { 'domains.slug': alias },
      { $set: { 'domains.$[domain].slug': slug } },
      { arrayFilters: [{ 'domain.slug': alias }] }
    );
  }
  return renamed;
}

/** Creates the canonical identities that are missing and fixes their names. */
export async function syncCanonicalDomains() {
  const renamed = await renameAliasedDomains();
  const result = await Domain.bulkWrite(
    DOMAIN_NAMES.map((name) => ({
      updateOne: {
        filter: { slug: domainSlug(name) },
        update: { $set: { name } },
        upsert: true,
        // A rerun must not touch what is already there.
        timestamps: false,
      },
    }))
  );
  return {
    created: result.upsertedCount,
    updated: result.modifiedCount + renamed,
  };
}
