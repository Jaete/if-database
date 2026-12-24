import HomeScreen from '@/components/HomeScreen';
import { connectDB } from '@/lib/db';
import { loadPublishedHome } from '@/services/homeContent.service';
import type { IHomeSummary } from '@/lib/homeSummary';
import { getAuthorizedSession } from '@/services/auth.service';
import { getHomeSummary } from '@/services/home.service';

export const dynamic = 'force-dynamic';

export default async function Home() {
  // The payload reaches the browser even before the login screen lets the page
  // show, so nothing personal is read without a session.
  let summary: IHomeSummary | null = null;
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    if (session) {
      summary = JSON.parse(JSON.stringify(await getHomeSummary(session)));
    }
  } catch (error) {
    console.error('Failed to load the home summary:', error);
  }

  const content = await loadPublishedHome();

  return (
    <main>
      <HomeScreen content={content} summary={summary} />
    </main>
  );
}
