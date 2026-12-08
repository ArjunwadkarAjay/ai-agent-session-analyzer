import test from 'node:test';
import assert from 'node:assert/strict';

import { pairingUrl } from '../lib/pairing.mjs';

test('pairing preserves a HashRouter route', () => {
  const pair = pairingUrl('https://example.test/app/#/lab', 'ws://localhost:47321', 'a b');
  assert.equal(pair, 'https://example.test/app/#/lab?bridge=ws%3A%2F%2Flocalhost%3A47321&token=a%20b');
});

test('pairing uses the app root when no route is supplied', () => {
  const pair = pairingUrl('https://example.test/app', 'ws://localhost:47321', 'token');
  assert.equal(pair, 'https://example.test/app/#/?bridge=ws%3A%2F%2Flocalhost%3A47321&token=token');
});
