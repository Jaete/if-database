import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Isekai Fantasy — Fórum de RPG',
  description: 'Isekai Fantasy, fórum de RPG narrativo em português.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  colorScheme: 'dark light',
};

// `?tema=claro|escuro` on the iframe URL wins (the forum sends the saved pick
// that way). Opened on its own, the portal uses the app's `ifdb-theme` choice;
// without either it follows the OS. In the forum frame the choice is the
// forum's (see useForumSession).
const THEME_SCRIPT = `try{var d=document.documentElement,t=new URLSearchParams(location.search).get('tema');if(t==='claro')d.dataset.theme='light';else if(t==='escuro')d.dataset.theme='dark';else if(window.parent===window){var s=localStorage.getItem('ifdb-theme');if(s==='light'||s==='dark')d.dataset.theme=s}}catch(e){}`;

export default function PortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Name in the top bar, same font as the forum's. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=BBH+Sans+Hegarty&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
