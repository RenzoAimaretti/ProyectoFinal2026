import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SCOPE,
  describeScope,
  emptyStateCopy,
  farmChoices,
  farmOptions,
  isScopeActive,
  lotChoices,
  lotOptions,
  reconcileScope,
  scopeFileLabel,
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

test('the filters line never shows a raw id: a level missing from the options is left out', () => {
  assert.equal(
    describeScope({ clientId: 'c1', farmId: 'f-gone', lotId: '' }, OPTIONS),
    'Filtros: cliente Cliente A',
  );
  assert.equal(describeScope({ clientId: 'c-gone', farmId: '', lotId: '' }, OPTIONS), null);
  assert.doesNotMatch(
    describeScope({ clientId: 'c-gone', farmId: 'f-gone', lotId: 'l3' }, OPTIONS) ?? '',
    /gone/,
  );
});

const SAME_NAMES = {
  clients: [
    { id: 'c1', name: 'Agro del Sur S.A.' },
    { id: 'c2', name: 'Los Álamos S.R.L.' },
  ],
  farms: [
    { id: 'f1', name: 'La Esperanza', clientId: 'c1' },
    { id: 'f2', name: 'La Esperanza', clientId: 'c2' },
  ],
  lots: [
    { id: 'l1', name: 'Lote 1', farmId: 'f1' },
    { id: 'l2', name: 'Lote 1', farmId: 'f2' },
  ],
};

test('with "Todos" clients, a farm option adds its client; with a client chosen, only the farm', () => {
  assert.deepEqual(
    farmOptions(SAME_NAMES, EMPTY_SCOPE),
    [
      { value: 'f1', label: 'La Esperanza · Agro del Sur S.A.' },
      { value: 'f2', label: 'La Esperanza · Los Álamos S.R.L.' },
    ],
  );
  assert.deepEqual(farmOptions(SAME_NAMES, { ...EMPTY_SCOPE, clientId: 'c2' }), [
    { value: 'f2', label: 'La Esperanza' },
  ]);
});

test('with "Todos" farms, a lot option adds its farm; with a farm chosen, only the lot', () => {
  assert.deepEqual(lotOptions(SAME_NAMES, { ...EMPTY_SCOPE, clientId: 'c1' }), [
    { value: 'l1', label: 'Lote 1 · La Esperanza' },
  ]);
  assert.deepEqual(
    lotOptions(SAME_NAMES, EMPTY_SCOPE).map((option) => option.label),
    ['Lote 1 · La Esperanza', 'Lote 1 · La Esperanza'],
  );
  assert.deepEqual(lotOptions(SAME_NAMES, { clientId: 'c1', farmId: 'f1', lotId: '' }), [
    { value: 'l1', label: 'Lote 1' },
  ]);
});

test('a parent missing from the options leaves the plain name', () => {
  const orphan = { ...SAME_NAMES, clients: [], farms: [] };
  assert.deepEqual(farmOptions({ ...SAME_NAMES, clients: [] }, EMPTY_SCOPE)[0], {
    value: 'f1',
    label: 'La Esperanza',
  });
  assert.deepEqual(lotOptions(orphan, EMPTY_SCOPE)[0], { value: 'l1', label: 'Lote 1' });
});

test('the file label is the name of the most specific active level, if the options know it', () => {
  assert.equal(scopeFileLabel(EMPTY_SCOPE, OPTIONS), null);
  assert.equal(scopeFileLabel({ ...EMPTY_SCOPE, clientId: 'c1' }, OPTIONS), 'Cliente A');
  assert.equal(scopeFileLabel({ clientId: 'c1', farmId: 'f2', lotId: '' }, OPTIONS), 'Campo 2');
  assert.equal(scopeFileLabel({ clientId: 'c1', farmId: 'f1', lotId: 'l1' }, OPTIONS), 'Lote 1');
  assert.equal(scopeFileLabel({ clientId: 'c1', farmId: 'f1', lotId: 'l-gone' }, OPTIONS), null);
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
