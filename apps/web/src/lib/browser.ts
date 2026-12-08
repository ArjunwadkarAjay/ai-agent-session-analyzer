/**
 * Browsers that cannot reach the local bridge from the HTTPS app.
 *
 * Safari (WebKit) treats `ws://localhost` from an HTTPS page as blocked mixed content and
 * offers no permission to allow it, unlike Chrome/Edge (Local Network Access prompt) and
 * Firefox (localhost is trusted). On iPhone and iPad every browser uses WebKit, so they are
 * all affected. The bridge also runs on a computer, so a phone could not reach it anyway.
 */
export function isWebKitOnlyBrowser(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, maxTouchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints): boolean {
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1); // iPadOS reports as a Mac
  if (iOS) return true;
  const safari = /Safari\//.test(ua) && /Version\/\d/.test(ua);
  const other = /Chrome\/|Chromium\/|CriOS|FxiOS|Firefox\/|Edg\/|EdgiOS|OPR\/|Brave/.test(ua);
  return safari && !other;
}

/**
 * The browser's own page for this site's permissions. Websites cannot open `chrome://` (or
 * `edge://`, `brave://`, `opera://`) pages, so the app shows this address for the user to copy
 * into the address bar. Returns null for browsers without such a page.
 */
export function siteSettingsUrl(origin = typeof location === 'undefined' ? '' : location.origin, ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, isBrave = typeof navigator !== 'undefined' && 'brave' in navigator): string | null {
  if (!/Chrome\/|Chromium\//.test(ua) || isWebKitOnlyBrowser(ua)) return null;
  const scheme = /Edg\//.test(ua) ? 'edge' : /OPR\//.test(ua) ? 'opera' : isBrave ? 'brave' : 'chrome';
  return `${scheme}://settings/content/siteDetails?site=${encodeURIComponent(origin)}`;
}
