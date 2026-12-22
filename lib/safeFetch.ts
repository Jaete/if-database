// SERVER ONLY (node:dns / node:https). Never import from a client component;
// the browser-safe URL checks live in `lib/publicUrl.ts`.
//
// SSRF defence for fetching a user-supplied image URL:
//  1. `assertPublicHttpsUrl`: https, no userinfo, default port, public-looking
//     hostname.
//  2. DNS is resolved HERE; if ANY resolved address is non-public the request
//     is refused.
//  3. The connection is pinned to those already-validated addresses through a
//     custom `lookup` on https.request, so a second DNS answer (rebinding)
//     is never consulted. The URL keeps the hostname, so SNI, the Host header
//     and certificate validation still use the real name.
//  4. No redirects are followed (a 3xx is a failure): a redirect target would
//     need the same validation and no image host we care about needs it.
//  5. One 20 s deadline covers connect, headers AND body; the body is read in
//     streaming with a byte ceiling; no cookies/credentials are sent.

import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import {
  assertPublicHttpsUrl,
  isPublicAddress,
  parseIPv4,
  parseIPv6,
  SafeFetchError,
} from './publicUrl';

export {
  assertPublicHttpsUrl,
  isPublicAddress,
  isPublicHttpsUrl,
  SafeFetchError,
  type TSafeFetchReason,
} from './publicUrl';

export interface IResolved {
  address: string;
  family: 4 | 6;
}

export interface IPinnedResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: AsyncIterable<Uint8Array>;
}

/** Performs the HTTPS GET against the pinned (already validated) addresses. */
export type TPinnedRequest = (
  url: URL,
  init: { addresses: IResolved[]; signal: AbortSignal }
) => Promise<IPinnedResponse>;

export interface ISafeFetchOptions {
  timeoutMs: number;
  maxBytes: number;
  /** DNS resolver (injectable for tests). */
  resolve?: (hostname: string) => Promise<IResolved[]>;
  /** Transport (injectable for tests). */
  fetchImpl?: TPinnedRequest;
}

const defaultResolve = async (hostname: string): Promise<IResolved[]> =>
  (await dnsLookup(hostname, { all: true, verbatim: true })).map((a) => ({
    address: a.address,
    family: a.family === 6 ? 6 : 4,
  }));

const pinnedRequest: TPinnedRequest = (url, { addresses, signal }) =>
  new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: 'GET',
        signal,
        agent: false,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; ImageFetcher/1.0)',
          accept: 'image/*',
        },
        // Only ever hands back the pre-validated addresses.
        lookup: (_host, options, callback) => {
          const list = addresses.map((a) => ({
            address: a.address,
            family: a.family,
          }));
          if ((options as { all?: boolean }).all) {
            (callback as (e: null, a: typeof list) => void)(null, list);
          } else {
            (callback as (e: null, a: string, f: number) => void)(
              null,
              list[0].address,
              list[0].family
            );
          }
        },
      },
      (res) => {
        const headers: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          headers[k] = Array.isArray(v) ? v[0] : v;
        }
        resolve({ status: res.statusCode ?? 0, headers, body: res });
      }
    );
    req.on('error', reject);
    req.end();
  });

/** Addresses are normalised (IPv4-mapped ones keep their embedded check). */
const familyOf = (address: string): 4 | 6 | null =>
  parseIPv4(address) ? 4 : parseIPv6(address) ? 6 : null;

/** Validates the URL and every DNS answer; returns what to pin to. */
async function resolvePublic(
  url: URL,
  resolve: NonNullable<ISafeFetchOptions['resolve']>
): Promise<IResolved[]> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const literal = familyOf(host);
  if (literal) return [{ address: host, family: literal }];
  let answers: IResolved[];
  try {
    answers = await resolve(host);
  } catch {
    throw new SafeFetchError('fetch-failed');
  }
  if (answers.length === 0) throw new SafeFetchError('fetch-failed');
  // Reject if ANY answer is non-public: mixed answers are a rebinding trick.
  for (const a of answers) {
    if (!familyOf(a.address) || !isPublicAddress(a.address)) {
      throw new SafeFetchError('blocked-host');
    }
  }
  return answers;
}

/** Downloads one public https image; see the header for the guarantees. */
export async function safeFetchImage(
  value: string,
  options: ISafeFetchOptions
): Promise<{ buffer: Buffer; contentType: string }> {
  const url = assertPublicHttpsUrl(value);
  const signal = AbortSignal.timeout(options.timeoutMs);
  const send = options.fetchImpl ?? pinnedRequest;

  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener(
      'abort',
      () => reject(new SafeFetchError('fetch-failed')),
      { once: true }
    );
  });
  // A rejection after the race settled must not become unhandled.
  deadline.catch(() => undefined);

  const download = async () => {
    // DNS counts against the same deadline: a stuck resolver must not hang us.
    const addresses = await resolvePublic(
      url,
      options.resolve ?? defaultResolve
    );
    const response = await send(url, { addresses, signal });
    if (response.status !== 200) throw new SafeFetchError('fetch-failed');
    const contentType = (response.headers['content-type'] ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (
      !contentType.startsWith('image/') &&
      contentType !== 'application/octet-stream'
    ) {
      throw new SafeFetchError('bad-type');
    }
    const declared = Number(response.headers['content-length']);
    if (Number.isFinite(declared) && declared > options.maxBytes) {
      throw new SafeFetchError('too-large');
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > options.maxBytes) throw new SafeFetchError('too-large');
      chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks), contentType };
  };

  try {
    return await Promise.race([download(), deadline]);
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    throw new SafeFetchError('fetch-failed');
  }
}
