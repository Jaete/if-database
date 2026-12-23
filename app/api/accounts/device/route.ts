import type { NextRequest } from 'next/server';
import { APP_DEVICE_COOKIE } from '@/lib/accountVault';
import { vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { revokeDevice } from '@/services/accountVault.service';
import { clearAppDevice } from '@/services/accountVaultAccess.service';

// "Desconectar este navegador": the cookie is all it needs.
export async function DELETE(request: NextRequest) {
  return vaultRoute(request, async () => {
    await revokeDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value);
    return clearAppDevice(vaultJson({ ok: true }));
  });
}
