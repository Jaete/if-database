import type { NextRequest } from 'next/server';
import { parsePassword, parseUsername } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { cancelPending, createPending } from '@/services/accountVault.service';
import {
  appDevice,
  FORUM_BASE,
  requireMember,
  requireProven,
} from '@/services/accountVaultAccess.service';

// Account B: typed name and password wait here for B's proof.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const fields = await readFields(request);
    const username = required(parseUsername(fields.username));
    const password = required(parsePassword(fields.password));
    const token = await createPending(device, username, password);
    const hop = new URLSearchParams({
      ifdb_troca: '1',
      t: token,
      para: username,
    });
    return vaultJson(
      {
        url: `/contas/trocar?t=${token}`,
        forumUrl: `${FORUM_BASE}/forum#${hop}`,
      },
      201
    );
  });
}

// The proof may already be B's (not a member yet): the device is enough.
export async function DELETE(request: NextRequest) {
  return vaultRoute(request, async () => {
    await requireProven();
    const device = await appDevice(request);
    if (device) await cancelPending(device);
    return vaultJson({ ok: true });
  });
}
