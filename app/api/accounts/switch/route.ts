import type { NextRequest } from 'next/server';
import { parseForumUserId } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { appSwitchTarget } from '@/services/accountVault.service';
import { requireMember } from '@/services/accountVaultAccess.service';
import { resolveProvenForumUser } from '@/services/forumAuth.service';
import { setProvenSession } from '@/services/forumSession.service';

// Switches the APP session only; the forum stays on whatever account it had.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const fields = await readFields(request);
    const target = required(parseForumUserId(fields.target));
    await appSwitchTarget(device, target);
    const user = await resolveProvenForumUser(target);
    // Linked on the forum but never signed in to the app.
    if (!user) return vaultJson({ error: 'conta_sem_acesso' }, 409);
    return setProvenSession(vaultJson({ ok: true }), user, target);
  });
}
