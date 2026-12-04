// DOM anchors of the stacked sections of the panel (see PortalStack). A
// section id is a `PortalScreenId` that lives in the stack (`topo`, `menu`,
// `bloco:<id>`, `organizar`...). Pure helpers: no React.

/** `id` of the element that wraps a section. */
export const sectionDomId = (sectionId: string): string =>
  `portal-section-${sectionId}`;

/** `id` of the title of a section: the element that takes the focus. */
export const sectionTitleDomId = (sectionId: string): string =>
  `portal-section-title-${sectionId}`;

/** Smooth, unless the user asked for less motion. */
export const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';

/**
 * Scrolls the page to a section (the CSS `scroll-margin-top` keeps it clear of
 * the fixed bar), opening the collapsed panel that holds it. False when the
 * section is not on the page.
 */
export function scrollToSection(
  sectionId: string,
  behavior: ScrollBehavior = scrollBehavior()
): boolean {
  const element = document.getElementById(sectionDomId(sectionId));
  if (!element) return false;
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.parentElement
  ) {
    if (node instanceof HTMLDetailsElement) node.open = true;
  }
  element.scrollIntoView({ block: 'start', behavior });
  return true;
}
