import type { Metadata } from 'next';
import { FORUM_BASE } from '@/services/forumAuth.service';
import AlertSettings from '@/components/AlertSettings';

export const metadata: Metadata = {
  title: 'Avisos de aventura · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? null;

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{
    discord?: string | string[];
    sso_error?: string | string[];
    confirmada?: string | string[];
  }>;
}) {
  // Data is read by the client: the session may only start after this render.
  const query = await searchParams;
  return (
    <main>
      <AlertSettings
        discordResult={first(query.discord)}
        ssoError={first(query.sso_error)}
        confirmed={first(query.confirmada) === '1'}
        forumOrigin={FORUM_BASE.replace(/\/+$/, '')}
      />
    </main>
  );
}
