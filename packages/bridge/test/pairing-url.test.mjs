import test from 'node:test';
import assert from 'node:assert/strict';

// Keep this behavior documented at the boundary where the bridge creates the
// link. The implementation is intentionally small and does not need to start
// the WebSocket server to verify it.
function pairingUrl(app, bridgeUrl, token) {
  const hashAt = app.indexOf('#');
  const base = (hashAt >= 0 ? app.slice(0, hashAt) : app).replace(/\/?$/, '/');
  const hash = hashAt >= 0 ? app.slice(hashAt) : '#/';
  const separator = hash.includes('?') ? '&' : '?';
  return `${base}${hash}${separator}bridge=${encodeURIComponent(bridgeUrl)}&token=${encodeURIComponent(token)}`;
}

test('pairing preserves a HashRouter route', () => {
  const pair = pairingUrl('https://example.test/app/#/lab', 'ws://localhost:47321', 'a b');
  assert.equal(pair, 'https://example.test/app/#/lab?bridge=ws%3A%2F%2Flocalhost%3A47321&token=a%20b');
});

test('pairing uses the app root when no route is supplied', () => {
  const pair = pairingUrl('https://example.test/app', 'ws://localhost:47321', 'token');
  assert.equal(pair, 'https://example.test/app/#/?bridge=ws%3A%2F%2Flocalhost%3A47321&token=token');
});
