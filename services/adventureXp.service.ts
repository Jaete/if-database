import PlayerModel from '../db/players/players';

/**
 * XP pool (counted from the start of the sealed level) of each sheet, by id.
 * Read-only support for the finish screen's "XP atual → novo" bar: the public
 * adventure projection does not carry it.
 */
export async function getXpPools(
  ids: string[]
): Promise<Record<string, number>> {
  const valid = ids.filter((id) => /^[0-9a-f]{24}$/i.test(id));
  if (!valid.length) return {};
  const docs = await PlayerModel.find({ _id: { $in: valid } })
    .select('experience')
    .lean<{ _id: unknown; experience?: { current?: number } }[]>();
  return Object.fromEntries(
    docs.map((d) => [String(d._id), Number(d.experience?.current) || 0])
  );
}
