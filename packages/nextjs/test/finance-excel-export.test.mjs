import { test } from 'node:test';
import assert from 'node:assert/strict';
import writeXlsxFile from 'write-excel-file/node';
import { describeValuationNote } from '../src/app/dashboard/finanzas/format.ts';
import {
  buildProfitabilityWorkbook,
  profitabilityFileName,
  reportExportFailure,
} from '../src/app/dashboard/finanzas/excel-export.ts';

const MONEY = '"$ "#,##0.00';

function lot(id, overrides = {}) {
  return {
    lotId: id,
    lotName: `Lote ${id}`,
    farmName: `Campo ${id}`,
    clientName: `Cliente ${id}`,
    areaHa: '100.5000',
    incomeArs: '1234567.89',
    standardCostArs: '400000.00',
    expensesArs: '100000.50',
    costArs: '500000.50',
    marginArs: '734567.39',
    marginPerHaArs: '7309.13',
    profitability: '1.4691',
    ...overrides,
  };
}

function list(lots, overrides = {}) {
  return {
    mode: 'AL_APROBAR',
    range: { campaign: '2025/26', from: '2025-07-01', to: '2026-06-30' },
    lots,
    totals: {
      areaHa: '201.0000',
      incomeArs: '2469135.78',
      costArs: '1000001.00',
      marginArs: '1469134.78',
      marginPerHaArs: '7309.13',
      profitability: '1.4691',
    },
    pending: { reports: 0, hectares: '0' },
    valuation: { usdRateType: null, priceDate: null },
    ...overrides,
  };
}

const NOTES = ['Campaña 2025/26 (01/07/2025 al 30/06/2026)', 'Valorización: Al aprobar.'];

/** The row whose first cell reads `text`. */
function rowStartingWith(data, text) {
  return data.find((row) => row[0]?.value === text);
}

test('the sheet has the split columns with the cost breakdown, in order and in bold', () => {
  const { data } = buildProfitabilityWorkbook(list([lot('a')]), [lot('a')], NOTES);
  const header = rowStartingWith(data, 'Campo');

  assert.deepEqual(
    header.map((cell) => cell.value),
    [
      'Campo',
      'Lote',
      'Cliente',
      'Superficie (ha)',
      'Ingreso',
      'Costo estándar',
      'Gastos',
      'Costo total',
      'Margen bruto',
      'Margen / ha',
      'Rentabilidad (%)',
    ],
  );
  assert.ok(header.every((cell) => cell.fontWeight === 'bold'));
});

test('above the table come the title and the notes of the screen, then a blank row', () => {
  const notes = [...NOTES, '2 partes aprobados sin valorizar (30 ha).'];
  const { data } = buildProfitabilityWorkbook(list([lot('a')]), [lot('a')], notes);

  assert.equal(data[0][0].value, 'Rentabilidad por lote');
  assert.equal(data[0][0].fontWeight, 'bold');
  assert.deepEqual(
    data.slice(1, 4).map((row) => row[0].value),
    notes,
  );
  assert.deepEqual(data[4], []);
  assert.equal(data[5][0].value, 'Campo');
});

test('each lot row keeps the given order and stores every figure as a number with its format', () => {
  const rows = [lot('b', { marginArs: '-1500.00' }), lot('a')];
  const { data } = buildProfitabilityWorkbook(list(rows), rows, NOTES);
  const first = rowStartingWith(data, 'Campo b');

  assert.ok(data.indexOf(first) < data.indexOf(rowStartingWith(data, 'Campo a')));
  assert.deepEqual(
    first.map((cell) => cell.value),
    ['Campo b', 'Lote b', 'Cliente b', 100.5, 1234567.89, 400000, 100000.5, 500000.5, -1500, 7309.13, 1.4691],
  );
  assert.deepEqual(
    first.slice(3).map((cell) => cell.format),
    ['#,##0.00', MONEY, MONEY, MONEY, MONEY, MONEY, MONEY, '0.0%'],
  );
  assert.ok(first.slice(3).every((cell) => cell.type === Number));
});

test('a figure the API leaves undefined is an empty cell, not a dash', () => {
  const row = lot('a', { costArs: '0.00', marginPerHaArs: null, profitability: null });
  const { data } = buildProfitabilityWorkbook(list([row]), [row], NOTES);
  const cells = rowStartingWith(data, 'Campo a');

  assert.equal(cells[9], null);
  assert.equal(cells[10], null);
});

test('the firm total uses the API totals and a fixed sum of the breakdown columns, with no formula', () => {
  const rows = [lot('a'), lot('b', { standardCostArs: '250000.25', expensesArs: '0.00' })];
  const { data } = buildProfitabilityWorkbook(list(rows), rows, NOTES);
  const total = rowStartingWith(data, 'Total de la firma');

  assert.equal(data.at(-1), total);
  assert.deepEqual(
    total.map((cell) => cell?.value ?? null),
    [
      'Total de la firma',
      null,
      null,
      201,
      2469135.78,
      650000.25,
      100000.5,
      1000001,
      1469134.78,
      7309.13,
      1.4691,
    ],
  );
  for (const cell of [total[5], total[6]]) {
    assert.equal(cell.type, Number);
    assert.equal(cell.format, MONEY);
  }
  assert.ok(total.filter(Boolean).every((cell) => cell.fontWeight === 'bold'));
});

test('the breakdown totals are summed exactly, without binary-float drift', () => {
  const rows = [
    lot('a', { standardCostArs: '0.10', expensesArs: '-0.30' }),
    lot('b', { standardCostArs: '0.20', expensesArs: '0.10' }),
  ];
  const total = buildProfitabilityWorkbook(list(rows), rows, NOTES).data.at(-1);

  assert.equal(total[5].value, 0.3);
  assert.equal(total[6].value, -0.2);
});

test('a third note (the unvalued-reports notice) shifts the lot rows by one row', () => {
  const rows = [lot('a'), lot('b')];
  const notes = [...NOTES, '2 partes aprobados sin valorizar (30 ha).'];
  const { data } = buildProfitabilityWorkbook(list(rows), rows, notes);

  assert.equal(data[6][0].value, 'Campo a');
  assert.equal(data[7][0].value, 'Campo b');
  assert.equal(data[8][0].value, 'Total de la firma');
});

test('with no lots the breakdown totals are a plain zero', () => {
  const { data } = buildProfitabilityWorkbook(list([]), [], NOTES);
  const total = data.at(-1);

  assert.equal(total[0].value, 'Total de la firma');
  assert.equal(data.at(-2)[0].value, 'Campo');
  for (const cell of [total[5], total[6]]) {
    assert.equal(cell.value, 0);
    assert.equal(cell.type, Number);
  }
});

test('the sheet follows the sorted rows it is given while the totals stay the API ones', () => {
  const apiOrder = [lot('a', { incomeArs: '10.00' }), lot('b', { incomeArs: '20.00' })];
  const sorted = [apiOrder[1], apiOrder[0]];
  const { data } = buildProfitabilityWorkbook(list(apiOrder), sorted, NOTES);

  assert.deepEqual(
    data.slice(5, 7).map((row) => row[0].value),
    ['Campo b', 'Campo a'],
  );
  assert.equal(data.at(-1)[4].value, 2469135.78);
});

test('the workbook names its sheet and gives every column a width', () => {
  const workbook = buildProfitabilityWorkbook(list([lot('a')]), [lot('a')], NOTES);

  assert.equal(workbook.sheet, 'Rentabilidad');
  assert.equal(workbook.columns.length, 11);
  assert.ok(workbook.columns.every((column) => column.width > 0));
});

test('the file name carries the range and the valuation mode', () => {
  assert.equal(
    profitabilityFileName({ campaign: '2025/26', from: '2025-07-01', to: '2026-06-30' }, 'AL_APROBAR'),
    'rentabilidad-2025-26-al-aprobar.xlsx',
  );
  assert.equal(
    profitabilityFileName({ campaign: null, from: '2025-08-01', to: '2025-12-31' }, 'A_VALOR_HOY'),
    'rentabilidad-2025-08-01_2025-12-31-a-valor-hoy.xlsx',
  );
});

test('the file name ends with the most specific active filter, as a plain slug', () => {
  const campaign = { campaign: '2025/26', from: '2025-07-01', to: '2026-06-30' };
  assert.equal(
    profitabilityFileName(campaign, 'AL_APROBAR', 'Lote 1'),
    'rentabilidad-2025-26-al-aprobar-lote-1.xlsx',
  );
  assert.equal(
    profitabilityFileName(campaign, 'AL_APROBAR', 'Agro del Sur S.A.'),
    'rentabilidad-2025-26-al-aprobar-agro-del-sur-sa.xlsx',
  );
  assert.equal(
    profitabilityFileName(campaign, 'A_VALOR_HOY', '  Los Álamos S.R.L. / El Ombú  '),
    'rentabilidad-2025-26-a-valor-hoy-los-alamos-srl-el-ombu.xlsx',
  );
});

test('no filter label, or one with nothing to keep, leaves the file name as before', () => {
  const campaign = { campaign: '2025/26', from: '2025-07-01', to: '2026-06-30' };
  for (const label of [null, undefined, '', ' ¿?. ']) {
    assert.equal(profitabilityFileName(campaign, 'AL_APROBAR', label), 'rentabilidad-2025-26-al-aprobar.xlsx');
  }
});

test('the workbook takes the filter label for its file name', () => {
  const workbook = buildProfitabilityWorkbook(list([lot('a')]), [lot('a')], [], 'Total filtrado', 'La Esperanza');
  assert.equal(workbook.fileName, 'rentabilidad-2025-26-al-aprobar-la-esperanza.xlsx');
});

test('a failed export is logged with its error and the user gets the retry message', () => {
  const logged = [];
  const failure = new Error('disk full');
  const message = reportExportFailure(failure, (...args) => logged.push(args));
  assert.equal(message, 'No se pudo generar el Excel. Probá de nuevo.');
  assert.equal(logged.length, 1);
  assert.ok(logged[0].includes(failure));
});

test('write-excel-file accepts the workbook and produces an xlsx (zip) file', async () => {
  const rows = [lot('a'), lot('b', { marginPerHaArs: null, profitability: null })];
  const workbook = buildProfitabilityWorkbook(list(rows), rows, NOTES);

  const buffer = await writeXlsxFile(workbook.data, {
    sheet: workbook.sheet,
    columns: workbook.columns,
  }).toBuffer();

  assert.equal(buffer.subarray(0, 2).toString('latin1'), 'PK');
});

test('the valuation note is the same text the calculator showed before the export', () => {
  assert.equal(
    describeValuationNote('AL_APROBAR', { usdRateType: null, priceDate: null }),
    'Importes valorizados al aprobar cada parte o al cargar cada gasto.',
  );
  assert.equal(
    describeValuationNote('A_VALOR_HOY', { usdRateType: null, priceDate: null }),
    'Kilos y dólares a precios de hoy. Los importes pactados en pesos no se ajustan.',
  );
  const withRate = describeValuationNote('A_VALOR_HOY', {
    usdRateType: 'OFICIAL_VENTA',
    priceDate: '2026-11-20T15:30:00.000Z',
  });
  assert.match(withRate, /^Kilos y dólares a precios de hoy \(dólar .+\), cotizaciones del .+\. Los importes pactados en pesos no se ajustan\.$/);
});

test('the total row takes its label as an input, "Total de la firma" by default', () => {
  const rows = [lot('a')];

  const filtered = buildProfitabilityWorkbook(list(rows), rows, NOTES, 'Total filtrado').data.at(-1);
  const plain = buildProfitabilityWorkbook(list(rows), rows, NOTES).data.at(-1);

  assert.equal(filtered[0].value, 'Total filtrado');
  assert.equal(filtered[0].fontWeight, 'bold');
  assert.equal(plain[0].value, 'Total de la firma');
});

test('a "Filtros:" note goes among the notes and shifts the rows like any other note', () => {
  const rows = [lot('a')];
  const notes = [...NOTES, 'Filtros: cliente Cliente A · campo Campo 2'];
  const { data } = buildProfitabilityWorkbook(list(rows), rows, notes, 'Total filtrado');

  assert.equal(data[3][0].value, 'Filtros: cliente Cliente A · campo Campo 2');
  assert.equal(data[6][0].value, 'Campo a');
  assert.equal(data[7][0].value, 'Total filtrado');
});
