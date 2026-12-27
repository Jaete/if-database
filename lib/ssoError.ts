/** Strips `sso_error` from the URL so a refresh does not resurface it. */
export function stripSsoError() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('sso_error')) return;

  params.delete('sso_error');
  const query = params.toString();
  window.history.replaceState(
    null,
    '',
    window.location.pathname + (query ? `?${query}` : '')
  );
}
