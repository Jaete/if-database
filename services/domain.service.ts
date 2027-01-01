import Domain from '../db/domains/domains';
import type IDomain from '../db/domains/domain';
import Deity from '../db/deities/deities';
import { DOMAIN_ALIASES, DOMAIN_NAMES, domainSlug } from '../db/l10n/domains';

export async function getAllDomains() {
  return Domain.find().sort({ name: 1 }).select('-__v').lean<IDomain[]>();
}

/** Moves records and deity links stored under an alias to the canonical slug. */
async function renameAliasedDomains() {
  let renamed = 0;
  for (const [alias, slug] of Object.entries(DOMAIN_ALIASES)) {
    if (await Domain.exists({ slug: alias })) {
      // Never two records of the same domain.
      if (await Domain.exists({ slug }))
        await Domain.deleteOne({ slug: alias });
      else await Domain.updateOne({ slug: alias }, { $set: { slug } });
      renamed += 1;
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
