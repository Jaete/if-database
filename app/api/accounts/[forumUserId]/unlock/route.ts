import type { NextRequest } from 'next/server';
import { parseForumUserId, parsePassword } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { unlockAccount } from '@/services/accountVault.service';
import { requireMember } from '@/services/accountVaultAccess.service';

interface IContext {
  params: Promise<{ forumUserId: string }>;
}

// Lets this browser switch to one account, with that account's password.
export async function POST(request: NextRequest, { params }: IContext) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const target = required(parseForumUserId((await params).forumUserId));
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    await unlockAccount(device, target, password);
    return vaultJson({ ok: true });
  });
}
