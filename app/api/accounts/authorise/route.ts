import type { NextRequest } from 'next/server';
import {
  APP_DEVICE_COOKIE,
  parseCode,
  parsePassword,
} from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupOf, revokeDevice } from '@/services/accountVault.service';
import {
  finishAuthorise,
  sendNotice,
  startAuthorise,
} from '@/services/accountVaultEmail.service';
import {
  requireProven,
  setAppDevice,
} from '@/services/accountVaultAccess.service';

// Two steps: `{password}` sends a code to the group's e-mail, then
// `{challenge, code}` authorises.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const fields = await readFields(request);
    const step =
      fields.code === undefined
        ? { password: required(parsePassword(fields.password)) }
        : { code: required(parseCode(fields.code)) };
    const group = await groupOf(forumUserId);
    if (!group) return vaultJson({ error: 'sem_grupo' }, 404);

    let token: string;
    if (step.code === undefined) {
      const started = await startAuthorise(group, step.password, 'app');
      if (started.token === undefined) return vaultJson(started, 202);
      token = started.token;
    } else {
      token = await finishAuthorise(group, 'app', fields.challenge, step.code);
    }
    await revokeDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value);
    await sendNotice(group, 'browser', request);
    return setAppDevice(vaultJson({ ok: true }), token);
  });
}
