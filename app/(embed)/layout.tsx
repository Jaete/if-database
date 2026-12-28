import type { Metadata, Viewport } from 'next';
import EmbedThemeToggle from '@/components/EmbedThemeToggle';
import '@/app/globals.css';

export const metadata: Metadata = {
  title: 'Ficha de personagem',
  robots: { index: false, follow: false },
};

// The embed follows the OS theme until the viewer flips the corner toggle
// (EmbedThemeToggle). Inside the forum's iframe the storage is partitioned, so
// that choice is the forum's own, separate from the app's. The forum can still
// force a theme with `?tema=claro|escuro` on the iframe URL, which wins.
export const viewport: Viewport = {
  colorScheme: 'dark light',
};

// Order: ?tema= on the URL, then the pick of the forum's theme switch, then the
// stored choice, then the OS (no attribute). The shop and tavern embeds ignore
// the stored choice and have no switch. A framed embed asks its parent for the
// forum's pick (acoes-rapidas.js answers, and repeats it when it changes) and
// keeps it, so the next embed paints right at once. When the theme comes from
// the host, `data-theme-host` hides the corner toggle: its pick would be lost on
// the next load. Each storage read is guarded so blocked storage does not drop
// `?tema=` or the request to the parent.
const THEME_SCRIPT = `try{var d=document.documentElement,n={claro:'light',escuro:'dark'},q=n[new URLSearchParams(location.search).get('tema')],framed=window.parent!==window,get=function(k){try{return localStorage.getItem(k)}catch(x){return null}},f=framed&&get('ifdb-forum-tema');if(framed&&(q||n[f]))d.dataset.themeHost='';var s=q||n[f]||(!/^\\/embed\\/(loja|taverna)/.test(location.pathname)&&get('ifdb-theme'));if(s==='light'||s==='dark')d.dataset.theme=s;if(framed){addEventListener('message',function(e){var m=e.data;if(e.source!==window.parent||!m||m.source!=='ifdb-forum'||m.type!=='theme'||!n[m.theme])return;d.dataset.theme=n[m.theme];d.dataset.themeHost='';try{localStorage.setItem('ifdb-forum-tema',m.theme)}catch(x){}});window.parent.postMessage({source:'ifdb-embed',type:'theme:ask'},'*')}}catch(e){}`;

export default function EmbedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Cinzel is referenced by the typography mixins but not loaded anywhere else. */}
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
      <body>
        {children}
        <EmbedThemeToggle />
      </body>
    </html>
  );
}
