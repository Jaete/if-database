// What the browser knows about the signed-in account. Only about the viewer:
// it goes into the HTML of every page. Types only, safe for client components.

export interface ISessionUser {
  username: string;
  role: string;
  provider: string;
  // Só contas do fórum têm avatar, e ele vem do banco a cada verify.
  avatarUrl?: string;
  // Conta do fórum ligada; serve para reconhecer as fichas que são suas.
  forumUserId?: number;
  // Só mostra o link das aventuras; a barreira real é a página e a API.
  canManageAdventures?: boolean;
  // Só mostra o link das contas vinculadas; a barreira real é a página.
  canSeeLinkedAccounts?: boolean;
  // Só mostram o link do painel do portal; a barreira real é a API.
  canEditPortal?: boolean;
  // Só mostra o link das medalhas; a barreira real é a página e a API.
  canManageMedals?: boolean;
  isPortalOwner?: boolean;
}
