import { createHmac, hkdfSync, timingSafeEqual } from 'crypto';
import {
  CODE_ADDRESS_LIMIT,
  CODE_MAX_ATTEMPTS,
  CODE_SUBJECT_LIMIT,
  CODE_TTL_MS,
  NOTICE_ADDRESS_LIMIT,
  RESEND_COOLDOWN,
  REVOKE_LINK_TTL_MS,
  addressKey,
  deviceLabel,
  isToken,
  maskEmail,
  newCode,
  newToken,
} from '../lib/accountVault';
import { jwtSecret } from '../lib/jwtSecret';
import {
  openSecret,
  sealSecret,
  vaultAad,
  vaultMacs,
} from '../lib/vaultCrypto';
import {
  canSendMail,
  codeMail,
  noticeMail,
  sendMail,
  type TNotice,
} from '../lib/vaultMail';
import ForumAccountLink from '../db/forumAccountLinks/forumAccountLinks';
import VaultTicket from '../db/vaultTickets/vaultTickets';
import type { IVaultTicket } from '../db/vaultTickets/vaultTicket';
import {
  VaultError,
  groupEmail,
  issueDevice,
  matchGroupPassword,
  revokeAllAccess,
  takeHit,
  vaultReady,
  type TVaultChannel,
} from './accountVault.service';

// E-mail codes, activity notices and the "disconnect everything" link.

type TPurpose = NonNullable<IVaultTicket['purpose']>;

interface IScope {
  purpose: TPurpose;
  /** Group id, or `u<forumUserId>` before there is a group. */
  subject: string;
  channel?: TVaultChannel;
  /** Only this browser may confirm the code. */
  deviceHash?: string;
}

const codeMacs = (
  record: Pick<
    IVaultTicket,
    | 'tokenHash'
    | 'purpose'
    | 'subject'
    | 'channel'
    | 'deviceHash'
    | 'unlocked'
    | 'secret'
  >,
  slot: 'new' | 'current',
  code: string
) =>
  vaultMacs(
    [
      'code',
      record.tokenHash,
      record.purpose,
      record.subject,
      record.channel ?? '',
      record.deviceHash ?? '',
      (record.unlocked ?? []).join(','),
      record.secret?.data,
      slot,
      code,
    ].join('|')
  );

const challengeHashes = (challenge: string) =>
  vaultMacs(`challenge|${challenge}`);

const addressRate = (email: string) =>
  vaultMacs(`address|${addressKey(email)}`)[0];

/**
 * Sends a code to `email` (and a second one to `currentEmail`) and returns the
 * random handle the same browser confirms them with.
 */
export async function createChallenge(
  input: IScope & {
    email: string;
    currentEmail?: string | null;
    groupId?: string;
    forumUserId?: number;
    unlocked?: number[];
  }
) {
  await vaultReady();
  if (!canSendMail()) throw new VaultError('email_indisponivel', 503);
  const { email, currentEmail, ...record } = input;
  const scope = `${record.purpose}|${record.subject}|${record.channel ?? ''}`;

  const cooldown = await takeHit(
    `mailwait:${scope}`,
    RESEND_COOLDOWN,
    'aguarde_reenvio'
  );
  const taken = [cooldown];
  try {
    taken.push(
      await takeHit(`mailfor:${record.subject}`, CODE_SUBJECT_LIMIT),
      await takeHit(`mailto:${addressRate(email)}`, CODE_ADDRESS_LIMIT)
    );
    if (currentEmail) {
      taken.push(
        await takeHit(`mailto:${addressRate(currentEmail)}`, CODE_ADDRESS_LIMIT)
      );
    }
  } catch (error) {
    // Nothing is sent, so nothing is counted.
    await VaultTicket.deleteMany({ _id: { $in: taken } });
    throw error;
  }

  const challenge = newToken();
  const [tokenHash] = challengeHashes(challenge);
  const code = newCode();
  const currentCode = currentEmail ? newCode() : null;
  const data = {
    ...record,
    kind: 'code' as const,
    tokenHash,
    secret: sealSecret(email, vaultAad(tokenHash, 'email')),
    attempts: 0,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  };
  // Only the newest code works.
  await VaultTicket.deleteMany({
    kind: 'code',
    purpose: record.purpose,
    subject: record.subject,
    ...(record.channel ? { channel: record.channel } : {}),
  });
  await VaultTicket.create({
    ...data,
    codeMac: codeMacs(data, 'new', code)[0],
    ...(currentCode
      ? { currentMac: codeMacs(data, 'current', currentCode)[0] }
      : {}),
  });

  try {
    const use = record.purpose;
    if (currentEmail && currentCode) {
      await sendMail(codeMail(currentEmail, 'current', currentCode));
    }
    await sendMail(codeMail(email, use, code));
  } catch {
    // The person may try again at once; the hourly counters stay.
    await VaultTicket.deleteMany({ $or: [{ _id: cooldown }, { tokenHash }] });
    throw new VaultError('email_falhou', 502);
  }
  return {
    challenge,
    email: maskEmail(email),
    current: currentEmail ? maskEmail(currentEmail) : null,
  };
}

const sameMac = (saved: string, candidates: string[]) =>
  candidates.some(
    (mac) =>
      mac.length === saved.length &&
      timingSafeEqual(Buffer.from(mac), Buffer.from(saved))
  );

/** Single use, at most 5 attempts, only for the scope it was created for. */
export async function consumeChallenge(
  scope: IScope,
  challenge: string | undefined,
  code: string,
  currentCode?: string
) {
  await vaultReady();
  if (!isToken(challenge)) throw new VaultError('codigo_expirado', 410);
  const filter = {
    kind: 'code' as const,
    tokenHash: { $in: challengeHashes(challenge) },
    purpose: scope.purpose,
    subject: scope.subject,
    ...(scope.channel ? { channel: scope.channel } : {}),
    ...(scope.deviceHash ? { deviceHash: scope.deviceHash } : {}),
    usedAt: null,
    expiresAt: { $gt: new Date() },
  };
  // Counted before comparing, so parallel guesses cannot exceed the limit.
  const record = await VaultTicket.findOneAndUpdate(
    { ...filter, attempts: { $lt: CODE_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  )
    .select('+secret')
    .lean();
  if (!record?.codeMac || !record.secret) {
    throw new VaultError('codigo_expirado', 410);
  }
  const right =
    sameMac(record.codeMac, codeMacs(record, 'new', code)) &&
    (!record.currentMac ||
      sameMac(
        record.currentMac,
        codeMacs(record, 'current', currentCode ?? '')
      ));
  if (!right) throw new VaultError('codigo_incorreto', 403);
  const claimed = await VaultTicket.findOneAndUpdate(filter, {
    $set: { usedAt: new Date() },
  }).lean();
  if (!claimed) throw new VaultError('codigo_expirado', 410);
  return {
    email: openSecret(record.secret, vaultAad(record.tokenHash!, 'email')),
    unlocked: record.unlocked ?? [],
    changesEmail: !!record.currentMac,
  };
}

export const discardCodes = (groupId: string) =>
  VaultTicket.deleteMany({ kind: 'code', groupId });

// ===== NEW BROWSER =====

/**
 * First step: the password of a saved account. A group that has no e-mail yet
 * is let in at once (it can do nothing but confirm one).
 */
export async function startAuthorise(
  groupId: string,
  password: string,
  channel: TVaultChannel
) {
  const unlocked = await matchGroupPassword(groupId, password);
  const email = await groupEmail(groupId);
  if (!email) {
    return { token: await issueDevice(groupId, channel, unlocked) };
  }
  const { challenge, email: masked } = await createChallenge({
    purpose: 'authorise',
    subject: groupId,
    groupId,
    channel,
    unlocked,
    email,
  });
  return { challenge, email: masked };
}

/** Second step: the code sent to the group's e-mail. */
export async function finishAuthorise(
  groupId: string,
  channel: TVaultChannel,
  challenge: string | undefined,
  code: string
) {
  const { unlocked } = await consumeChallenge(
    { purpose: 'authorise', subject: groupId, channel },
    challenge,
    code
  );
  const links = await ForumAccountLink.find({
    groupId,
    forumUserId: { $in: unlocked },
  }).lean();
  if (!links.length) throw new VaultError('codigo_expirado', 410);
  return issueDevice(
    groupId,
    channel,
    links.map((l) => l.forumUserId)
  );
}

// ===== NOTICES =====

// Independent of the vault key: the link must work even with the vault off.
const revokeHash = (token: string) => {
  const key = hkdfSync('sha256', jwtSecret(), '', 'ifdb-vault-revoke-v1', 32);
  return createHmac('sha256', Buffer.from(key)).update(token).digest('hex');
};

/** For a change that may delete the group: read the address first. */
export const noticeAddress = (groupId: string) =>
  groupEmail(groupId).catch(() => null);

/**
 * Tells the group's mailbox what happened. Never fails the action that already
 * took place.
 */
export async function sendNotice(
  groupId: string,
  what: TNotice,
  request: Request,
  address?: string | null
) {
  try {
    const to = address === undefined ? await groupEmail(groupId) : address;
    if (!to) return;
    await takeHit(`notice:${addressRate(to)}`, NOTICE_ADDRESS_LIMIT);
    const token = newToken();
    const now = new Date();
    await VaultTicket.create({
      kind: 'revoke',
      groupId,
      tokenHash: revokeHash(token),
      expiresAt: new Date(now.getTime() + REVOKE_LINK_TTL_MS),
    });
    await sendMail(
      noticeMail({
        to,
        what,
        when: now,
        device: deviceLabel(request.headers.get('user-agent')),
        token,
      })
    );
  } catch (error) {
    console.error('Vault notice error:', (error as Error)?.name);
  }
}

/** Uses a notice link. False when it is unknown, expired or already used. */
export async function revokeByLink(token: string): Promise<boolean> {
  if (!isToken(token)) return false;
  await vaultReady();
  const link = await VaultTicket.findOneAndUpdate(
    {
      kind: 'revoke',
      tokenHash: revokeHash(token),
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } }
  ).lean();
  if (!link?.groupId) return false;
  try {
    await revokeAllAccess(link.groupId);
  } catch (error) {
    await VaultTicket.updateOne({ _id: link._id }, { $unset: { usedAt: 1 } });
    throw error;
  }
  return true;
}
