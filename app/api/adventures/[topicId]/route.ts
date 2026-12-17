import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import {
  deleteAdventureAdmin,
  getAdventureAdmin,
  updateAdventureAdmin,
  type IUpdateAdventureAdminInput,
} from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const access = await requireAdventureAdmin({ write: false });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    return adminJson({
      adventure: await getAdventureAdmin(topicId, access.reader),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure get error');
  }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    const input: IUpdateAdventureAdminInput = {};
    if (body?.title !== undefined) {
      if (body.title !== null && typeof body.title !== 'string') {
        return adminJson({ error: 'Título inválido.' }, { status: 400 });
      }
      input.title = body.title;
    }
    if (body?.refreshTitle !== undefined) {
      if (body.refreshTitle !== true) {
        return adminJson({ error: 'Pedido inválido.' }, { status: 400 });
      }
      input.refreshTitle = true;
    }
    if (body?.narratorForumUserId !== undefined) {
      const id = body.narratorForumUserId;
      if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
        return adminJson({ error: 'Narrador inválido.' }, { status: 400 });
      }
      input.narratorForumUserId = id;
    }
    if (body?.expectedUpdatedAt !== undefined) {
      if (typeof body.expectedUpdatedAt !== 'string') {
        return adminJson({ error: 'Versão inválida.' }, { status: 400 });
      }
      input.expectedUpdatedAt = body.expectedUpdatedAt;
    }
    return adminJson({
      adventure: await updateAdventureAdmin(topicId, input, access.actor),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure update error');
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    // Absent confirm is allowed here; the service accepts it only for an
    // active adventure with no participants and answers 400 otherwise.
    const confirm = body?.confirm;
    if (
      confirm !== undefined &&
      typeof confirm !== 'string' &&
      typeof confirm !== 'number'
    ) {
      return adminJson(
        { error: 'Confirme digitando o número do tópico.' },
        { status: 400 }
      );
    }
    return adminJson(
      await deleteAdventureAdmin(topicId, confirm, access.actor)
    );
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure delete error');
  }
}
