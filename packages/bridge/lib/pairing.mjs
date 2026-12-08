/**
 * Build the one-click pairing link the bridge prints and opens. Keeps the app's
 * HashRouter route (e.g. `#/lab`) and appends the bridge URL and token to it.
 */
export function pairingUrl(app, bridgeUrl, token) {
  const hashAt = app.indexOf('#');
  const base = (hashAt >= 0 ? app.slice(0, hashAt) : app).replace(/\/?$/, '/');
  const hash = hashAt >= 0 ? app.slice(hashAt) : '#/';
  const separator = hash.includes('?') ? '&' : '?';
  return `${base}${hash}${separator}bridge=${encodeURIComponent(bridgeUrl)}&token=${encodeURIComponent(token)}`;
}
