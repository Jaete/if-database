import type { NextRequest } from 'next/server';
import { parseCode } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupEmail, setGroupEmail } from '@/services/accountVault.service';
import {
  consumeChallenge,
  discardCodes,
  sendNotice,
} from '@/services/accountVaultEmail.service';
import { requireMember } from '@/services/accountVaultAccess.service';

// Saves the group's e-mail once its code(s) are typed.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const { groupId, tokenHash } = device;
    const fields = await readFields(request);
    const code = required(parseCode(fields.code));
    const previous = await groupEmail(groupId);
    const currentCode = previous
      ? required(parseCode(fields.currentCode))
      : undefined;
    const { email, changesEmail } = await consumeChallenge(
      { purpose: 'email', subject: groupId, deviceHash: tokenHash },
      fields.challenge,
      code,
      currentCode
    );
    // A request made before the group had an address cannot replace one.
    if (changesEmail !== !!previous) {
      return vaultJson({ error: 'codigo_expirado' }, 410);
    }
    await setGroupEmail(groupId, email);
    await discardCodes(groupId);
    if (previous) {
      await sendNotice(groupId, 'emailChanged', request, previous);
    }
    return vaultJson({ ok: true });
  });
}
