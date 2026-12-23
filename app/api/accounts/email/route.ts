import type { NextRequest } from 'next/server';
import { parseEmail } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupEmail, groupOf } from '@/services/accountVault.service';
import { createChallenge } from '@/services/accountVaultEmail.service';
import {
  appDevice,
  requireProven,
} from '@/services/accountVaultAccess.service';

// Sends the code(s) for the first e-mail of a group or for a change of e-mail.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const email = required(parseEmail((await readFields(request)).email));
    const group = await groupOf(forumUserId);

    // Before the first password: nothing to protect yet but the address.
    if (!group) {
      const sent = await createChallenge({
        purpose: 'signup',
        subject: `u${forumUserId}`,
        forumUserId,
        email,
      });
      return vaultJson(sent, 202);
    }

    const device = await appDevice(request);
    if (device?.groupId !== group) {
      return vaultJson({ error: 'dispositivo_nao_autorizado' }, 403);
    }
    const currentEmail = await groupEmail(group);
    if (currentEmail === email) {
      return vaultJson({ error: 'mesmo_email' }, 409);
    }
    const sent = await createChallenge({
      purpose: 'email',
      subject: group,
      groupId: group,
      deviceHash: device.tokenHash,
      email,
      currentEmail,
    });
    return vaultJson(sent, 202);
  });
}
