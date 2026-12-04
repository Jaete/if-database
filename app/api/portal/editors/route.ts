import { NextResponse, type NextRequest } from 'next/server';
import {
  addEditor,
  listEditors,
  PORTAL_KEY,
  removeEditor,
} from '@/services/portal.service';
import { portalOwnerNames } from '@/lib/portalAccess';
import {
  guard,
  portalFailure,
  readJsonObject,
  requireSameOrigin,
} from '../_shared';

export const dynamic = 'force-dynamic';

const bad = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

const readUsername = (body: Record<string, unknown>): string | null =>
  typeof body.username === 'string' &&
  body.username.trim().length > 0 &&
  body.username.trim().length <= 64
    ? body.username.trim()
    : null;

// GET → { owners, editors } (any editor can see who edits).
export async function GET() {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    return NextResponse.json({
      owners: portalOwnerNames(),
      editors: await listEditors(PORTAL_KEY),
    });
  } catch (error) {
    return portalFailure(error);
  }
}

// POST { username } → { editors }. Owners only.
export async function POST(request: NextRequest) {
  try {
    const access = await guard(true);
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;
    const username = readUsername(body);
    if (!username) return bad('Informe o nome de usuário.');
    if (portalOwnerNames().includes(username)) {
      return bad('Essa pessoa já é dona do portal.', 409);
    }
    const editors = await addEditor(PORTAL_KEY, username, {
      username: access.username,
    });
    return NextResponse.json({ editors }, { status: 201 });
  } catch (error) {
    return portalFailure(error);
  }
}

// DELETE { username } → { editors }. Owners only; owners cannot be removed.
export async function DELETE(request: NextRequest) {
  try {
    const access = await guard(true);
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;
    const username = readUsername(body);
    if (!username) return bad('Informe o nome de usuário.');
    if (portalOwnerNames().includes(username)) {
      return bad('Donos do portal não podem ser removidos.', 409);
    }
    return NextResponse.json({
      editors: await removeEditor(PORTAL_KEY, username),
    });
  } catch (error) {
    return portalFailure(error);
  }
}
