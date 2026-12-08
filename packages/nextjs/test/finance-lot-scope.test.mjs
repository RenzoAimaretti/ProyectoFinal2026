import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SCOPE,
  describeScope,
  emptyStateCopy,
  farmChoices,
  isScopeActive,
  lotChoices,
  reconcileScope,
  selectClient,
  selectFarm,
  selectLot,
  totalLabel,
} from '../src/app/dashboard/finanzas/lot-scope.ts';

const OPTIONS = {
  clients: [
    { id: 'c1', name: 'Cliente A' },
    { id: 'c2', name: 'Cliente B' },
  ],
  farms: [
    { id: 'f1', name: 'Campo 1', clientId: 'c1' },
    { id: 'f2', name: 'Campo 2', clientId: 'c1' },
    { id: 'f3', name: 'Campo 3', clientId: 'c2' },
  ],
  lots: [
    { id: 'l1', name: 'Lote 1', farmId: 'f1' },
    { id: 'l2', name: 'Lote 2', farmId: 'f2' },
    { id: 'l3', name: 'Lote 3', farmId: 'f3' },
  ],
};

const ids = (items) => items.map((item) => item.id);

test('the scope starts empty: nothing is filtered', () => {
  assert.deepEqual(EMPTY_SCOPE, { clientId: '', farmId: '', lotId: '' });
  assert.equal(isScopeActive(EMPTY_SCOPE), false);
  assert.equal(isScopeActive({ ...EMPTY_SCOPE, farmId: 'f1' }), true);
});

test('choosing a client clears the farm and the lot', () => {
  const scope = { clientId: 'c1', farmId: 'f1', lotId: 'l1' };

  assert.deepEqual(selectClient(scope, 'c2'), { clientId: 'c2', farmId: '', lotId: '' });
  assert.deepEqual(selectClient(scope, ''), EMPTY_SCOPE);
});

test('choosing a farm keeps the client and clears the lot', () => {
  const scope = { clientId: 'c1', farmId: 'f1', lotId: 'l1' };

  assert.deepEqual(selectFarm(scope, 'f2'), { clientId: 'c1', farmId: 'f2', lotId: '' });
});

test('choosing a lot only sets the lot', () => {
  assert.deepEqual(selectLot({ clientId: 'c1', farmId: 'f1', lotId: '' }, 'l1'), {
    clientId: 'c1',
    farmId: 'f1',
    lotId: 'l1',
  });
});

test('with no client the farm list shows every farm with activity; with one, only its farms', () => {
  assert.deepEqual(ids(farmChoices(OPTIONS, EMPTY_SCOPE)), ['f1', 'f2', 'f3']);
  assert.deepEqual(ids(farmChoices(OPTIONS, { ...EMPTY_SCOPE, clientId: 'c1' })), ['f1', 'f2']);
});

test('with no farm the lot list shows the lots of the chosen client, or all; with a farm, only its lots', () => {
  assert.deepEqual(ids(lotChoices(OPTIONS, EMPTY_SCOPE)), ['l1', 'l2', 'l3']);
  assert.deepEqual(ids(lotChoices(OPTIONS, { ...EMPTY_SCOPE, clientId: 'c2' })), ['l3']);
  assert.deepEqual(ids(lotChoices(OPTIONS, { clientId: 'c1', farmId: 'f2', lotId: '' })), ['l2']);
  assert.deepEqual(ids(lotChoices(OPTIONS, { ...EMPTY_SCOPE, farmId: 'f3' })), ['l3']);
});

test('a new range keeps a selection that its options still contain, with the same object', () => {
  const scope = { clientId: 'c1', farmId: 'f1', lotId: 'l1' };

  assert.equal(reconcileScope(scope, OPTIONS), scope);
});

test('a client that is no longer in the options clears the whole selection', () => {
  const scope = { clientId: 'gone', farmId: 'f1', lotId: 'l1' };

  assert.deepEqual(reconcileScope(scope, OPTIONS), EMPTY_SCOPE);
});

test('a farm that is gone clears the farm and the lot but keeps the client', () => {
  const scope = { clientId: 'c1', farmId: 'gone', lotId: 'l1' };

  assert.deepEqual(reconcileScope(scope, OPTIONS), { clientId: 'c1', farmId: '', lotId: '' });
});

test('a lot that is gone clears only the lot', () => {
  const scope = { clientId: 'c1', farmId: 'f1', lotId: 'gone' };

  assert.deepEqual(reconcileScope(scope, OPTIONS), { clientId: 'c1', farmId: 'f1', lotId: '' });
});

test('an empty scope stays the same object', () => {
  assert.equal(reconcileScope(EMPTY_SCOPE, OPTIONS), EMPTY_SCOPE);
});

test('the filters line names only the active levels, in order', () => {
  assert.equal(describeScope(EMPTY_SCOPE, OPTIONS), null);
  assert.equal(
    describeScope({ clientId: 'c1', farmId: 'f2', lotId: '' }, OPTIONS),
    'Filtros: cliente Cliente A · campo Campo 2',
  );
  assert.equal(describeScope({ clientId: '', farmId: '', lotId: 'l3' }, OPTIONS), 'Filtros: lote Lote 3');
});

test('the total row says "Total filtrado" only while a filter is active', () => {
  assert.equal(totalLabel(false), 'Total de la firma');
  assert.equal(totalLabel(true), 'Total filtrado');
});

test('the empty state says that no lot of the filter has activity when one is active', () => {
  assert.match(emptyStateCopy(true).subtitle, /Ningún lote del filtro/);
  assert.match(emptyStateCopy(false).subtitle, /Ningún lote de la firma/);
  assert.equal(emptyStateCopy(false).title, 'Sin actividad en este rango');
});
