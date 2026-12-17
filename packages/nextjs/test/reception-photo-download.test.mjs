import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// H63: reception photos are served by an authenticated route, so the web must
// fetch them with the bearer token instead of pointing an <img> at the URL.
const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  location: { pathname: '/dashboard/recepciones', href: '/dashboard/recepciones' },
};

const { API_BASE, ApiError, TOKEN_KEY, downloadReceptionPhoto, setAuth } = await import('../src/api/client.ts');

const realFetch = globalThis.fetch;
let calls;

beforeEach(() => {
  storage.clear();
  Object.assign(window.location, { href: '/dashboard/recepciones' });
  calls = [];
  setAuth('access-token', 'refresh-token', { id: 'u-1', role: 'ADMIN' });
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const respondWith = (response) => {
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return response;
  };
};

test('downloads the photo from the API with the bearer token and no cache', async () => {
  respondWith(new Response(new Uint8Array([0x89, 0x50]), { status: 200, headers: { 'Content-Type': 'image/png' } }));

  const blob = await downloadReceptionPhoto('/receptions/r-1/photos/p-1/file');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${API_BASE}/receptions/r-1/photos/p-1/file`);
  assert.deepEqual(calls[0].init.headers, { Authorization: 'Bearer access-token' });
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [0x89, 0x50]);
});

test('a missing photo rejects with the API error and keeps the session', async () => {
  respondWith(new Response(JSON.stringify({ message: 'Photo not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } }));

  await assert.rejects(downloadReceptionPhoto('/receptions/r-1/photos/p-9/file'), (error) => error instanceof ApiError && error.status === 404);
  assert.equal(storage.get(TOKEN_KEY), 'access-token');
  assert.equal(window.location.href, '/dashboard/recepciones');
});

test('an expired session clears the stored auth and sends the user to login', async () => {
  respondWith(new Response('', { status: 401 }));

  await assert.rejects(downloadReceptionPhoto('/receptions/r-1/photos/p-1/file'), (error) => error instanceof ApiError && error.status === 401);
  assert.equal(storage.size, 0);
  assert.equal(window.location.href, '/login');
});
