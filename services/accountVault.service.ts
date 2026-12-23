import { randomUUID } from 'crypto';
import { connectDB } from '../lib/db';
import {
  AUTHORISE_LIMIT,
  DEVICE_MAX_AGE_SECONDS,
  MAX_ACCOUNTS,
  PENDING_TTL_MS,
  SUBMIT_LIMIT,
  SWITCH_TTL_MS,
  isToken,
  newToken,
  normalizeForumName,
  sameForumName,
  samePassword,
} from '../lib/accountVault';
import {
  openSecret,
  sealSecret,
  vaultAad,
  vaultMacs,
} from '../lib/vaultCrypto';
import ForumAccountLink from '../db/forumAccountLinks/forumAccountLinks';
import VaultDevice from '../db/vaultDevices/vaultDevices';
import VaultEmail from '../db/vaultEmails/vaultEmails';
import VaultTicket from '../db/vaultTickets/vaultTickets';
import type { IVaultDevice } from '../db/vaultDevices/vaultDevice';
import type { ISealedSecret } from '../lib/vaultCrypto';
import User from '../db/users/users';

/** An expected refusal; `code` is what the client receives. */
export class VaultError extends Error {
  constructor(
    public code: string,
    public status: number
  ) {
    super(code);
    this.name = 'VaultError';
  }
}

export type TVaultChannel = IVaultDevice['channel'];

export interface IVaultDeviceRef {
  groupId: string;
  tokenHash: string;
  /** Accounts this browser may switch to. */
  unlocked: number[];
}

export interface IVaultAccount {
  forumUserId: number;
  username: string;
  avatarUrl: string | null;
  /** Its password was never typed on the asking browser. */
  locked: boolean;
}

// The unique indexes are what enforce "one group per account": wait for them.
let ready: Promise<unknown> | null = null;
export async function vaultReady() {
  await connectDB();
  ready ??= Promise.all([
    ForumAccountLink.init(),
    VaultDevice.init(),
    VaultTicket.init(),
    VaultEmail.init(),
  ]).catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
}

// ===== RATE LIMITS =====

/** Counts one attempt; returns its id, to be forgiven on success. */
export async function takeHit(
  rateKey: string,
  limit: { max: number; windowMs: number },
  refusal = 'muitas_tentativas'
) {
  const now = Date.now();
  const hit = await VaultTicket.create({
    kind: 'hit',
    rateKey,
    expiresAt: new Date(now + limit.windowMs),
  });
  // Insert before counting: concurrent calls can only over-refuse.
  const count = await VaultTicket.countDocuments({
    kind: 'hit',
    rateKey,
    expiresAt: { $gt: new Date(now) },
  });
  if (count > limit.max) {
    await VaultTicket.deleteOne({ _id: hit._id });
    throw new VaultError(refusal, 429);
  }
  return hit._id;
}

// ===== DEVICES =====

const deviceHashes = (token: string) => vaultMacs(`device|${token}`);
const ticketHashes = (token: string) => vaultMacs(`ticket|${token}`);
const grantMacs = (
  tokenHash: string,
  groupId: string,
  forumUserId: number,
  deviceHash: string
) => vaultMacs(`grant|${tokenHash}|${groupId}|${forumUserId}|${deviceHash}`);

// Editing the group, channel or unlocked list in the database voids the record.
const deviceMacs = (device: Omit<IVaultDevice, 'mac' | 'expiresAt'>) =>
  vaultMacs(
    `bind|${device.tokenHash}|${device.channel}|${device.groupId}|${device.unlocked.join(',')}`
  );

const isSealedDevice = (device: IVaultDevice) =>
  deviceMacs(device).includes(device.mac);

const sortIds = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);

export async function findDevice(
  token: string | undefined,
  channel: TVaultChannel
): Promise<IVaultDeviceRef | null> {
  if (!isToken(token)) return null;
  await vaultReady();
  const device = await VaultDevice.findOne({
    tokenHash: { $in: deviceHashes(token) },
    channel,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!device || !isSealedDevice(device)) return null;
  const { groupId, tokenHash, unlocked } = device;
  return { groupId, tokenHash, unlocked };
}

export async function issueDevice(
  groupId: string,
  channel: TVaultChannel,
  unlockedIds: number[]
) {
  await vaultReady();
  const token = newToken();
  const [tokenHash] = deviceHashes(token);
  const unlocked = sortIds(unlockedIds);
  await VaultDevice.create({
    tokenHash,
    groupId,
    channel,
    unlocked,
    mac: deviceMacs({ tokenHash, groupId, channel, unlocked })[0],
    expiresAt: new Date(Date.now() + DEVICE_MAX_AGE_SECONDS * 1000),
  });
  return token;
}

/** Rewrites a device's unlocked list; retries if another request got first. */
async function setUnlocked(
  tokenHash: string,
  change: (ids: number[]) => number[]
) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const device = await VaultDevice.findOne({ tokenHash }).lean();
    // A tampered record is never signed again.
    if (!device || !isSealedDevice(device)) return;
    const unlocked = sortIds(change(device.unlocked));
    const [mac] = deviceMacs({
      tokenHash,
      groupId: device.groupId,
      channel: device.channel,
      unlocked,
    });
    const res = await VaultDevice.updateOne(
      { tokenHash, mac: device.mac },
      { $set: { unlocked, mac } }
    );
    if (res.matchedCount) return;
  }
  throw new Error('Device update conflict');
}

const unlockOn = (tokenHash: string, forumUserId: number) =>
  setUnlocked(tokenHash, (ids) => [...ids, forumUserId]);

export async function revokeDevice(token: string | undefined) {
  if (!isToken(token)) return;
  await vaultReady();
  const tokenHash = { $in: deviceHashes(token) };
  await VaultDevice.deleteMany({ tokenHash });
  await VaultTicket.deleteMany({
    kind: { $in: ['pending', 'code'] },
    deviceHash: tokenHash,
  });
}

/**
 * "Não fui eu": every browser of the group loses its authorisation and nothing
 * in flight survives. Needs no vault key.
 */
export async function revokeAllAccess(groupId: string) {
  await vaultReady();
  await Promise.all([
    VaultDevice.deleteMany({ groupId }),
    VaultTicket.deleteMany({
      groupId,
      kind: { $in: ['switch', 'pending', 'code'] },
    }),
  ]);
}

/**
 * After a change to the saved accounts: every other browser of the group loses
 * its authorisation and no unused switch token survives.
 */
async function revokeOtherAccess(groupId: string, keepTokenHash?: string) {
  const others = keepTokenHash ? { $ne: keepTokenHash } : { $exists: true };
  await Promise.all([
    VaultDevice.deleteMany({ groupId, tokenHash: others }),
    VaultTicket.deleteMany({ kind: 'pending', groupId, deviceHash: others }),
    VaultTicket.deleteMany({ kind: 'switch', groupId, usedAt: null }),
    VaultTicket.deleteMany({ kind: 'code', groupId }),
  ]);
}

// ===== VERIFIED E-MAIL =====

export async function groupEmail(groupId: string): Promise<string | null> {
  await vaultReady();
  const record = await VaultEmail.findOne({ groupId }).select('+secret').lean();
  return record ? openSecret(record.secret, vaultAad(groupId, 'email')) : null;
}

export async function setGroupEmail(groupId: string, email: string) {
  await vaultReady();
  await VaultEmail.updateOne(
    { groupId },
    { $set: { secret: sealSecret(email, vaultAad(groupId, 'email')) } },
    { upsert: true }
  );
}

/** Nothing is switched to or saved before the group has a verified e-mail. */
export async function requireEmail(groupId: string) {
  await vaultReady();
  if (!(await VaultEmail.exists({ groupId }))) {
    throw new VaultError('email_pendente', 403);
  }
}

// ===== GROUPS =====

export async function groupOf(forumUserId: number): Promise<string | null> {
  await vaultReady();
  const link = await ForumAccountLink.findOne({ forumUserId }).lean();
  return link?.groupId ?? null;
}

export async function listGroup(
  groupId: string,
  unlocked: number[] = []
): Promise<IVaultAccount[]> {
  await vaultReady();
  const links = await ForumAccountLink.find({ groupId })
    .sort({ createdAt: 1 })
    .lean();
  const users = await User.find({
    forumUserId: { $in: links.map((l) => l.forumUserId) },
  })
    .select('forumUserId avatarUrl')
    .lean();
  const avatars = new Map(users.map((u) => [u.forumUserId, u.avatarUrl]));
  return links.map((l) => ({
    forumUserId: l.forumUserId,
    username: l.forumUsername,
    avatarUrl: avatars.get(l.forumUserId) ?? null,
    locked: !unlocked.includes(l.forumUserId),
  }));
}

async function insertLink(
  groupId: string,
  forumUserId: number,
  forumUsername: string,
  password: string
) {
  try {
    await ForumAccountLink.create({
      groupId,
      forumUserId,
      forumUsername,
      secret: sealSecret(password, vaultAad(groupId, forumUserId)),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new VaultError('conta_ja_vinculada', 409);
    }
    throw error;
  }
}

export async function createGroup(
  forumUserId: number,
  forumUsername: string,
  password: string
) {
  await vaultReady();
  const groupId = randomUUID();
  await insertLink(groupId, forumUserId, forumUsername, password);
  return groupId;
}

export async function deleteGroup(groupId: string) {
  await vaultReady();
  await Promise.all([
    ForumAccountLink.deleteMany({ groupId }),
    VaultDevice.deleteMany({ groupId }),
    VaultTicket.deleteMany({ groupId }),
    VaultEmail.deleteMany({ groupId }),
  ]);
}

/** Removes one account; a group left empty disappears with its devices. */
export async function removeAccount(
  groupId: string,
  forumUserId: number,
  keepTokenHash?: string
) {
  await vaultReady();
  const res = await ForumAccountLink.deleteOne({ groupId, forumUserId });
  if (!res.deletedCount) throw new VaultError('conta_nao_encontrada', 404);
  await revokeOtherAccess(groupId, keepTokenHash);
  // If it is added again elsewhere, this browser must type it again.
  if (keepTokenHash) {
    await setUnlocked(keepTokenHash, (ids) =>
      ids.filter((id) => id !== forumUserId)
    );
  }
  const left = await ForumAccountLink.countDocuments({ groupId });
  if (!left) await deleteGroup(groupId);
  return { groupDeleted: !left };
}

/** The new password was typed on `device`, which is the only one kept. */
export async function updatePassword(
  device: Pick<IVaultDeviceRef, 'groupId' | 'tokenHash'>,
  forumUserId: number,
  password: string
) {
  const { groupId, tokenHash } = device;
  await requireEmail(groupId);
  const res = await ForumAccountLink.updateOne(
    { groupId, forumUserId },
    { $set: { secret: sealSecret(password, vaultAad(groupId, forumUserId)) } }
  );
  if (!res.matchedCount) throw new VaultError('conta_nao_encontrada', 404);
  await revokeOtherAccess(groupId, tokenHash);
  await unlockOn(tokenHash, forumUserId);
}

/** Accounts among `links` whose saved password is the typed one. */
function matchingAccounts(
  groupId: string,
  links: { forumUserId: number; secret: ISealedSecret }[],
  password: string
): number[] {
  const matched: number[] = [];
  let unreadable: unknown = null;
  for (const link of links) {
    try {
      const saved = openSecret(
        link.secret,
        vaultAad(groupId, link.forumUserId)
      );
      if (samePassword(saved, password)) matched.push(link.forumUserId);
    } catch (error) {
      unreadable = error;
    }
  }
  if (!matched.length) {
    if (unreadable) throw unreadable;
    throw new VaultError('senha_incorreta', 403);
  }
  return matched;
}

/**
 * Accounts of the group that have the typed password, to authorise a new
 * browser: only those are unlocked on it. Wrong attempts are limited.
 */
export async function matchGroupPassword(groupId: string, password: string) {
  await vaultReady();
  const hit = await takeHit(`auth:${groupId}`, AUTHORISE_LIMIT);
  const links = await ForumAccountLink.find({ groupId })
    .select('+secret')
    .lean();
  const matched = matchingAccounts(groupId, links, password);
  await VaultTicket.deleteOne({ _id: hit });
  return matched;
}

/** Checks the password of one account, without unlocking anything. */
export async function checkAccountPassword(
  groupId: string,
  forumUserId: number,
  password: string
) {
  await vaultReady();
  const hit = await takeHit(`auth:${groupId}`, AUTHORISE_LIMIT);
  const link = await ForumAccountLink.findOne({ groupId, forumUserId })
    .select('+secret')
    .lean();
  if (!link) throw new VaultError('conta_nao_encontrada', 404);
  matchingAccounts(groupId, [link], password);
  await VaultTicket.deleteOne({ _id: hit });
}

/** Unlocks one account on an authorised browser, with that account's password. */
export async function unlockAccount(
  device: IVaultDeviceRef,
  forumUserId: number,
  password: string
) {
  await requireEmail(device.groupId);
  await checkAccountPassword(device.groupId, forumUserId, password);
  await unlockOn(device.tokenHash, forumUserId);
}

// ===== SWITCH TOKENS =====

async function mintTicket(
  groupId: string,
  target: { forumUserId: number } | { pendingId: string },
  grantTo?: string
) {
  const token = newToken();
  const [tokenHash] = ticketHashes(token);
  await VaultTicket.create({
    kind: 'switch',
    groupId,
    tokenHash,
    ...(grantTo && 'forumUserId' in target
      ? {
          deviceHash: grantTo,
          grantMac: grantMacs(
            tokenHash,
            groupId,
            target.forumUserId,
            grantTo
          )[0],
        }
      : {}),
    expiresAt: new Date(Date.now() + SWITCH_TTL_MS),
    ...target,
  });
  return token;
}

/**
 * Single use, 60 s token to switch to an account unlocked on `device`. With
 * `typed` (the caller checked its password in this very request) the account is
 * unlocked on `device` and on the first party device only when the token is
 * redeemed: a cancelled or expired switch unlocks nothing.
 */
export async function mintSwitch(
  device: IVaultDeviceRef,
  forumUserId: number,
  typed = false
) {
  const { groupId } = device;
  await requireEmail(groupId);
  const link = await ForumAccountLink.findOne({ groupId, forumUserId }).lean();
  if (!link) throw new VaultError('conta_nao_encontrada', 404);
  if (!typed && !device.unlocked.includes(forumUserId)) {
    throw new VaultError('conta_bloqueada', 403);
  }
  const token = await mintTicket(
    groupId,
    { forumUserId },
    typed ? device.tokenHash : undefined
  );
  return { token, forumUserId, username: link.forumUsername };
}

export interface ISwitchCredentials {
  kind: 'account' | 'pending';
  username: string;
  password: string;
}

/**
 * Redeems a switch token. `device` must be the FIRST PARTY device of the group
 * the token was minted for: the token alone opens nothing.
 */
export async function redeemSwitch(
  token: string,
  device: IVaultDeviceRef
): Promise<ISwitchCredentials> {
  if (!isToken(token)) throw new VaultError('token_invalido', 400);
  await requireEmail(device.groupId);
  const filter = {
    kind: 'switch' as const,
    tokenHash: { $in: ticketHashes(token) },
    groupId: device.groupId,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  };
  const ticket = await VaultTicket.findOne(filter).lean();
  if (!ticket) throw new VaultError('token_invalido', 400);

  let credentials: ISwitchCredentials;
  let rateKey: string;
  let granted = false;
  if (ticket.pendingId) {
    const pending = await VaultTicket.findOne({
      _id: ticket.pendingId,
      kind: 'pending',
      groupId: device.groupId,
      deviceHash: device.tokenHash,
      expiresAt: { $gt: new Date() },
    })
      .select('+secret')
      .lean();
    if (!pending?.secret || !pending.typedName) {
      throw new VaultError('token_invalido', 400);
    }
    credentials = {
      kind: 'pending',
      username: pending.typedName,
      password: openSecret(pending.secret, vaultAad(device.groupId, 'pending')),
    };
    rateKey = `submit:${device.groupId}:${normalizeForumName(pending.typedName)}`;
  } else {
    const link = await ForumAccountLink.findOne({
      groupId: device.groupId,
      forumUserId: ticket.forumUserId,
    })
      .select('+secret')
      .lean();
    if (!link) throw new VaultError('token_invalido', 400);
    granted =
      !!ticket.grantMac &&
      grantMacs(
        ticket.tokenHash!,
        device.groupId,
        link.forumUserId,
        ticket.deviceHash ?? ''
      ).includes(ticket.grantMac);
    // Checked before anything is decrypted.
    if (!granted && !device.unlocked.includes(link.forumUserId)) {
      throw new VaultError('conta_bloqueada', 403);
    }
    credentials = {
      kind: 'account',
      username: link.forumUsername,
      password: openSecret(
        link.secret,
        vaultAad(device.groupId, link.forumUserId)
      ),
    };
    rateKey = `submit:${link.forumUserId}`;
  }

  const claimed = await VaultTicket.findOneAndUpdate(filter, {
    $set: { usedAt: new Date() },
  }).lean();
  if (!claimed) throw new VaultError('token_invalido', 400);
  await takeHit(rateKey, SUBMIT_LIMIT);
  if (granted) {
    // This browser and, when it asked, its iframe partition.
    await unlockOn(device.tokenHash, ticket.forumUserId!);
    if (ticket.deviceHash !== device.tokenHash) {
      await unlockOn(ticket.deviceHash!, ticket.forumUserId!);
    }
  }

  if (ticket.forumUserId) {
    await ForumAccountLink.updateOne(
      { forumUserId: ticket.forumUserId },
      { $set: { lastUsedAt: new Date() } }
    );
  }
  return credentials;
}

// ===== PENDING LINK =====

async function findPending(device: IVaultDeviceRef) {
  return VaultTicket.findOne({
    kind: 'pending',
    groupId: device.groupId,
    deviceHash: device.tokenHash,
    expiresAt: { $gt: new Date() },
  })
    .select('+secret')
    .lean();
}

export async function pendingName(device: IVaultDeviceRef) {
  await vaultReady();
  return (await findPending(device))?.typedName ?? null;
}

export async function cancelPending(device: IVaultDeviceRef) {
  await vaultReady();
  await VaultTicket.deleteMany({
    kind: 'pending',
    deviceHash: device.tokenHash,
  });
}

/** Keeps the typed account B for 15 min and mints the token that logs it in. */
export async function createPending(
  device: IVaultDeviceRef,
  typedName: string,
  password: string
) {
  await requireEmail(device.groupId);
  const accounts = await listGroup(device.groupId);
  if (accounts.some((a) => sameForumName(a.username, typedName))) {
    throw new VaultError('ja_no_grupo', 409);
  }
  if (accounts.length >= MAX_ACCOUNTS) {
    throw new VaultError('limite_de_contas', 409);
  }
  await cancelPending(device);
  const pending = await VaultTicket.create({
    kind: 'pending',
    groupId: device.groupId,
    deviceHash: device.tokenHash,
    typedName,
    secret: sealSecret(password, vaultAad(device.groupId, 'pending')),
    expiresAt: new Date(Date.now() + PENDING_TTL_MS),
  });
  return mintTicket(device.groupId, { pendingId: String(pending._id) });
}

/** What the "Vincular B" screen shows. `proven*` come from the nonce proof. */
export async function previewPending(
  device: IVaultDeviceRef,
  provenId: number,
  provenName: string
) {
  await vaultReady();
  const pending = await findPending(device);
  if (!pending?.typedName) throw new VaultError('sem_pendencia', 404);
  const matches = sameForumName(pending.typedName, provenName);
  // Another account's membership is only told to whoever typed its name.
  const group = matches ? await groupOf(provenId) : null;
  return {
    typedName: pending.typedName,
    provenName,
    matches,
    alreadyHere: group === device.groupId,
    inOtherGroup: !!group && group !== device.groupId,
  };
}

export async function confirmPending(
  device: IVaultDeviceRef,
  provenId: number,
  provenName: string,
  takeOver: boolean
) {
  await vaultReady();
  const pending = await findPending(device);
  if (!pending?.typedName || !pending.secret) {
    throw new VaultError('sem_pendencia', 404);
  }
  if (!sameForumName(pending.typedName, provenName)) {
    throw new VaultError('nome_diferente', 409);
  }
  const { groupId } = device;
  await requireEmail(groupId);
  let removed: { groupId: string; email: string | null } | null = null;
  const password = openSecret(pending.secret, vaultAad(groupId, 'pending'));
  const current = await groupOf(provenId);

  if (current === groupId) {
    await updatePassword(device, provenId, password);
  } else {
    if ((await listGroup(groupId)).length >= MAX_ACCOUNTS) {
      throw new VaultError('limite_de_contas', 409);
    }
    if (current) {
      if (!takeOver) throw new VaultError('em_outro_grupo', 409);
      // Read before: the group may disappear with its last account.
      const email = await groupEmail(current).catch(() => null);
      await removeAccount(current, provenId);
      removed = { groupId: current, email };
    }
    await insertLink(groupId, provenId, provenName, password);
    // Two confirmations at once must not leave the group over the limit.
    if ((await ForumAccountLink.countDocuments({ groupId })) > MAX_ACCOUNTS) {
      await ForumAccountLink.deleteOne({ groupId, forumUserId: provenId });
      throw new VaultError('limite_de_contas', 409);
    }
    // Its password was typed on this browser, when the request was made.
    await unlockOn(device.tokenHash, provenId);
  }
  await cancelPending(device);
  return { added: current !== groupId, removed };
}
