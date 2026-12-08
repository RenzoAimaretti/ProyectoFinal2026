import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canExport, currentLoad, requestKey } from '../src/app/dashboard/finanzas/calculator-request.ts';

const CAMPAIGN = { campaign: '2025/26' };
const NO_SCOPE = { clientId: '', farmId: '', lotId: '' };
const LOT_SCOPE = { clientId: 'c1', farmId: 'f1', lotId: 'l1' };

const listWith = (lots) => ({ lots });

test('the request key changes with the range, the mode and every scope level, and only with them', () => {
  const base = requestKey(CAMPAIGN, 'AL_APROBAR', NO_SCOPE);
  assert.equal(requestKey({ campaign: '2025/26' }, 'AL_APROBAR', { ...NO_SCOPE }), base);
  const others = [
    requestKey({ campaign: '2026/27' }, 'AL_APROBAR', NO_SCOPE),
    requestKey(CAMPAIGN, 'A_VALOR_HOY', NO_SCOPE),
    requestKey(CAMPAIGN, 'AL_APROBAR', { ...NO_SCOPE, clientId: 'c1' }),
    requestKey(CAMPAIGN, 'AL_APROBAR', { ...NO_SCOPE, farmId: 'f1' }),
    requestKey(CAMPAIGN, 'AL_APROBAR', { ...NO_SCOPE, lotId: 'l1' }),
  ];
  assert.equal(new Set([base, ...others]).size, others.length + 1);
});

test('with no answer yet the table is loading', () => {
  assert.deepEqual(currentLoad(null, requestKey(CAMPAIGN, 'AL_APROBAR', NO_SCOPE)), { status: 'loading' });
});

test('the answer of the current request is shown as it came, rows or error', () => {
  const key = requestKey(CAMPAIGN, 'AL_APROBAR', NO_SCOPE);
  const data = listWith([{ lotId: 'l1' }]);
  assert.deepEqual(currentLoad({ key, status: 'ready', data }, key), { status: 'ready', data });
  assert.deepEqual(currentLoad({ key, status: 'error', message: 'falló' }, key), {
    status: 'error',
    message: 'falló',
  });
});

test('the empty answer of the previous filter is shown as loading, never as the empty state', () => {
  // A lot filter, then a new campaign: the old filter has no activity there and the API answers empty
  // until the scope is reconciled and the table reloads.
  const previous = requestKey({ campaign: '2026/27' }, 'AL_APROBAR', LOT_SCOPE);
  const current = requestKey({ campaign: '2026/27' }, 'AL_APROBAR', NO_SCOPE);
  const stale = { key: previous, status: 'ready', data: listWith([]) };
  assert.deepEqual(currentLoad(stale, current), { status: 'loading' });
  assert.deepEqual(currentLoad({ key: previous, status: 'error', message: 'x' }, current), { status: 'loading' });
});

test('the export follows only the answer of the current request: stale rows cannot be exported', () => {
  const before = requestKey(CAMPAIGN, 'AL_APROBAR', NO_SCOPE);
  const after = requestKey(CAMPAIGN, 'AL_APROBAR', { ...NO_SCOPE, clientId: 'c1' });
  const answer = { key: before, status: 'ready', data: listWith([{ lotId: 'l1' }, { lotId: 'l2' }]) };

  assert.equal(canExport(currentLoad(answer, before), false), true);
  assert.equal(canExport(currentLoad(answer, after), false), false);
  assert.equal(canExport(currentLoad(answer, before), true), false);
  assert.equal(canExport(currentLoad({ ...answer, data: listWith([]) }, before), false), false);
  assert.equal(canExport(currentLoad({ key: before, status: 'error', message: 'x' }, before), false), false);
});
