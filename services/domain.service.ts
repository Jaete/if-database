import Domain from '../db/domains/domains';
import type IDomain from '../db/domains/domain';
import { DOMAIN_NAMES, domainSlug } from '../db/l10n/domains';

export async function getAllDomains() {
  return Domain.find().sort({ name: 1 }).select('-__v').lean<IDomain[]>();
}

/** Creates the canonical identities that are missing and fixes their names. */
export async function syncCanonicalDomains() {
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
  return { created: result.upsertedCount, updated: result.modifiedCount };
}
