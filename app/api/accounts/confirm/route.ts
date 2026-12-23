import type { NextRequest } from 'next/server';
import { readFields, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import {
  confirmPending,
  previewPending,
  VaultError,
} from '@/services/accountVault.service';
import { sendNotice } from '@/services/accountVaultEmail.service';
import {
  appDevice,
  forumNameOf,
  requireProven,
} from '@/services/accountVaultAccess.service';

export const dynamic = 'force-dynamic';

// The session here is B's proof; the device cookie is the group's. B is not a
// member yet, so `requireMember` does not apply.
async function caller(request: NextRequest) {
  const provenId = await requireProven();
  const device = await appDevice(request);
  if (!device) throw new VaultError('dispositivo_nao_autorizado', 403);
  return { device, provenId, provenName: await forumNameOf(provenId) };
}

export async function GET(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device, provenId, provenName } = await caller(request);
    return vaultJson(await previewPending(device, provenId, provenName));
  });
}

export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device, provenId, provenName } = await caller(request);
    const { takeOver } = await readFields(request);
    const { added, removed } = await confirmPending(
      device,
      provenId,
      provenName,
      takeOver === 'yes'
    );
    if (removed) {
      await sendNotice(
        removed.groupId,
        'accountRemoved',
        request,
        removed.email
      );
    }
    await sendNotice(
      device.groupId,
      added ? 'accountAdded' : 'passwordChanged',
      request
    );
    return vaultJson({ ok: true });
  });
}
