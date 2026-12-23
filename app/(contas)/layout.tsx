import type { Viewport } from 'next';
import '@/app/globals.css';

// Its own root layout: these pages are reached from the forum and prove the
// account there, so they carry neither the app's login screen nor its menu.

export const viewport: Viewport = {
  colorScheme: 'dark light',
};

// Same saved theme as the rest of the app (see app/(app)/layout.tsx).
const THEME_SCRIPT = `try{var t=localStorage.getItem('ifdb-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export default function AccountsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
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
      <body>{children}</body>
    </html>
  );
}
