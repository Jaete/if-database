import type { NextRequest, NextResponse } from 'next/server';
import {
  APP_DEVICE_COOKIE,
  DEVICE_MAX_AGE_SECONDS,
  EMBED_DEVICE_COOKIE,
} from '../lib/accountVault';
import { getProvenForumUser } from './auth.service';
import { getEmbedSession } from './embedAuth.service';
import { FORUM_BASE, readForumProfile } from './forumAuth.service';
import { findDevice, groupOf, VaultError } from './accountVault.service';

// Who is calling a vault route: nonce proven identity plus authorised browser.

/** Sent by top-level navigations from the forum (Lax), never by the iframe. */
export function appDeviceCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: DEVICE_MAX_AGE_SECONDS,
    path: '/',
  };
}

/** The iframe runs cross-site: see embedCookieOptions. */
export function embedDeviceCookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    partitioned: true,
    maxAge: DEVICE_MAX_AGE_SECONDS,
    path: '/api/embed/accounts',
  };
}

export function setAppDevice(response: NextResponse, token: string) {
  response.cookies.set(APP_DEVICE_COOKIE, token, appDeviceCookieOptions());
  return response;
}

export function setEmbedDevice(response: NextResponse, token: string) {
  response.cookies.set(EMBED_DEVICE_COOKIE, token, embedDeviceCookieOptions());
  return response;
}

export function clearAppDevice(response: NextResponse) {
  response.cookies.set(APP_DEVICE_COOKIE, '', {
    ...appDeviceCookieOptions(),
    maxAge: 0,
  });
  return response;
}

export function clearEmbedDevice(response: NextResponse) {
  response.cookies.set(EMBED_DEVICE_COOKIE, '', {
    ...embedDeviceCookieOptions(),
    maxAge: 0,
  });
  return response;
}

export const appDevice = (request: NextRequest) =>
  findDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value, 'app');

export const embedDevice = (request: NextRequest) =>
  findDevice(request.cookies.get(EMBED_DEVICE_COOKIE)?.value, 'embed');

export async function requireProven(): Promise<number> {
  const id = await getProvenForumUser();
  if (!id) throw new VaultError('sem_prova', 401);
  return id;
}

/** The real forum name of a proven account, read from its public profile. */
export async function forumNameOf(forumUserId: number): Promise<string> {
  const profile = await readForumProfile(forumUserId);
  if (!profile) throw new VaultError('forum_indisponivel', 502);
  return profile.username;
}

/** Proven account AND authorised browser, both of the same group. */
export async function requireMember(request: NextRequest) {
  const forumUserId = await requireProven();
  const device = await appDevice(request);
  if (!device || (await groupOf(forumUserId)) !== device.groupId) {
    throw new VaultError('dispositivo_nao_autorizado', 403);
  }
  return { forumUserId, device };
}

export async function requireEmbedSession() {
  const session = await getEmbedSession();
  if (!session) throw new VaultError('sem_sessao', 401);
  return session;
}

export { FORUM_BASE };
