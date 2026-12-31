import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Geist, Geist_Mono } from 'next/font/google';
import '@/app/globals.css';
import AuthProvider from '@/app/context/AuthContext';
import AuthGate from '@/components/AuthGate';
import type { ISessionUser } from '@/lib/sessionUser';
import { getAuthorizedSession } from '@/services/auth.service';
import { toSessionUser } from '@/services/sessionUser.service';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Bestiário de Terralém',
  description: 'Database de monstros para o sistema Isakai Fantasy',
  verification: {
    google: 'NsIr9pPAVzLWvCSpe9UFdyY7DJ5UMLP5CLhjaX5Nw-k',
  },
};

// Both schemes are supported; the `color-scheme` set on :root by the theme
// tokens decides which one applies.
export const viewport: Viewport = {
  colorScheme: 'dark light',
};

// Applies the saved theme choice before the first paint (no flash). Absent or
// invalid value = follow the OS. Keep the key in sync with useThemePreference.
const THEME_SCRIPT = `try{var t=localStorage.getItem('ifdb-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

// Lets the first paint be the page instead of the loading screen. A refused or
// unreadable session is just "signed out": /api/auth/verify still decides, and
// clears the cookie, which a layout render cannot do.
async function readInitialUser(): Promise<ISessionUser | null> {
  // Outside the try: the dynamic rendering signal has to reach Next.
  await cookies();
  try {
    const session = await getAuthorizedSession();
    return session ? await toSessionUser(session) : null;
  } catch (error) {
    console.error('Failed to read the session:', error);
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialUser = await readInitialUser();

  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Cinzel is referenced by the typography mixins. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&display=swap"
        />
      </head>
      <body cz-shortcut-listen="true">
        <AuthProvider initialUser={initialUser}>
          <AuthGate>{children}</AuthGate>
        </AuthProvider>
      </body>
    </html>
  );
}
