// Switches that are easy to flip once the panel is in use.

/**
 * Ask for confirmation before "Salvar rascunho". The design asked for it, but
 * saving a draft does not change the home, so it may turn out to be noise:
 * set to `false` to save straight away.
 */
export const CONFIRM_SAVE_DRAFT = true;

/** How long a toast stays on screen. */
export const NOTICE_MS = 4000;

/** The toast that offers "Desfazer" stays longer, so there is time to click. */
export const UNDO_NOTICE_MS = 8000;
