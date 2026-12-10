import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import '@/app/globals.css';
import AuthProvider from '@/app/context/AuthContext';
import AuthGate from '@/components/AuthGate';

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body cz-shortcut-listen="true">
        <AuthProvider>
          <AuthGate>{children}</AuthGate>
        </AuthProvider>
      </body>
    </html>
  );
}
