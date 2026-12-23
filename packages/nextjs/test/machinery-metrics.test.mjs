import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MACHINE_ACTIVITY_TYPE_LABELS } from '../src/api/client.ts';
import { summarizeUsage, canManageFleet, machineTypeOptions, MACHINE_TYPE_DEFAULTS, resolveMachineType, NEW_MACHINE_TYPE_OPTION, formatCalendarDay, alertLimits, argentineToday, canRegisterMaintenance, lastServiceDate, maintenanceRequest, machineStatusChange } from '../src/app/dashboard/maquinaria/metrics.ts';

test('usage totals come only from task-linked usages, never legacy activities', () => {
  const usages = [
    { machineId: 'a', taskId: 't1', usageHours: 2, hectares: 3 },
    { machineId: 'a', taskId: 't2', usageHours: null, hectares: 1 },
    { machineId: 'b', taskId: 't3', usageHours: 7, hectares: 8 },
  ];
  assert.deepEqual(summarizeUsage('a', usages), { usageHours: 2, hectares: 4 });
  assert.deepEqual(summarizeUsage('missing', usages), { usageHours: 0, hectares: 0 });
});

test('only ADMIN may see management sections', () => {
  assert.equal(canManageFleet('ADMIN'), true);
  for (const role of ['SUPERVISOR', 'OPERARIO', undefined, null]) {
    assert.equal(canManageFleet(role), false);
  }
});

test('machine type options are deduplicated case-insensitively and keep known types', () => {
  const options = machineTypeOptions([' tractor ', 'Tractor', 'Pulverizadora', null, '', 'Acoplado']);
  assert.equal(options.filter(type => type.toLowerCase() === 'tractor').length, 1);
  assert.ok(options.includes('Pulverizadora'));
  assert.ok(options.includes('Acoplado'));
  assert.ok(options.includes(MACHINE_TYPE_DEFAULTS[0]));
  assert.deepEqual([...options].sort(), options, 'options stay sorted');
});

test('a new machine type comes from the free-text field only when requested', () => {
  assert.equal(resolveMachineType(NEW_MACHINE_TYPE_OPTION, '  Mixer  '), 'Mixer');
  assert.equal(resolveMachineType('Tractor', 'ignored'), 'Tractor');
  assert.equal(resolveMachineType(NEW_MACHINE_TYPE_OPTION, '   '), '');
  assert.equal(resolveMachineType('', ''), '');
});

test('a machine usage work date is shown as its calendar day in any time zone', () => {
  assert.equal(formatCalendarDay('2026-12-09T00:00:00.000Z'), '09/12/2026');
  assert.equal(formatCalendarDay('2026-12-09'), '09/12/2026');
  assert.equal(formatCalendarDay(null), '—');
  assert.equal(formatCalendarDay(undefined), '—');
  assert.equal(formatCalendarDay('not a date'), '—');
});

test('alerts compare the usage since the last maintenance, not the lifetime total', () => {
  const alert = { usageHours: 1840, hectares: 2950, hoursSinceService: 12, hectaresSinceService: 30, hoursLimit: 250, hectaresLimit: 500 };
  assert.deepEqual(alertLimits(alert), []);
  assert.deepEqual(alertLimits({ ...alert, hoursSinceService: 225, hectaresSinceService: 510 }), [
    { label: 'Horas', used: 225, limit: 250, unit: 'h' },
    { label: 'Hectáreas', used: 510, limit: 500, unit: 'ha' },
  ]);
  assert.deepEqual(alertLimits({ ...alert, hoursSinceService: 224.9 }), []);
  assert.deepEqual(alertLimits({ ...alert, hoursSinceService: 999, hoursLimit: null }), []);
});

test('only a maintenance counts as the last service, a repair does not', () => {
  const activities = [
    { machineId: 'a', type: 'MANTENIMIENTO', date: '2026-03-12T03:00:00.000Z' },
    { machineId: 'a', type: 'MANTENIMIENTO', date: '2026-09-03T03:00:00.000Z' },
    { machineId: 'a', type: 'REPARACION', date: '2026-11-01T03:00:00.000Z' },
    { machineId: 'b', type: 'MANTENIMIENTO', date: '2026-12-01T03:00:00.000Z' },
  ];
  assert.equal(lastServiceDate('a', activities), '2026-09-03T03:00:00.000Z');
  assert.equal(lastServiceDate('c', activities), null);
});

test('ADMIN and SUPERVISOR register maintenance, an operator does not', () => {
  assert.equal(canRegisterMaintenance('ADMIN'), true);
  assert.equal(canRegisterMaintenance('SUPERVISOR'), true);
  for (const role of ['OPERARIO', undefined, null]) assert.equal(canRegisterMaintenance(role), false);
});

test('today is the Argentine day even when UTC is already on the next one', () => {
  assert.equal(argentineToday(new Date('2026-12-24T01:30:00.000Z')), '2026-12-23');
  assert.equal(argentineToday(new Date('2026-12-24T03:00:00.000Z')), '2026-12-24');
});

test('maintenance form builds the request at the start of the Argentine day', () => {
  const form = { machineId: 'm1', type: 'MANTENIMIENTO', date: '2026-12-23', cost: '150000.5', spareParts: ' Filtros y aceite ', observations: '  ' };
  assert.deepEqual(maintenanceRequest(form, '2026-12-23'), { body: {
    machineId: 'm1', type: 'MANTENIMIENTO', date: '2026-12-23T00:00:00-03:00', cost: 150000.5, spareParts: 'Filtros y aceite', observations: null,
  } });
  assert.equal(maintenanceRequest({ ...form, type: 'REPARACION', observations: ' Correa ' }, '2026-12-23').body.observations, 'Correa');
});

test('maintenance form reports what is missing instead of sending it', () => {
  const form = { machineId: 'm1', type: 'MANTENIMIENTO', date: '2026-12-20', cost: '100', spareParts: 'Aceite', observations: '' };
  for (const [change, message] of [
    [{ machineId: '' }, 'Elegí la máquina.'],
    [{ date: '' }, 'Indicá la fecha.'],
    [{ date: '2026-12-24' }, 'La fecha no puede ser futura.'],
    [{ cost: '' }, 'Indicá un costo mayor que 0.'],
    [{ cost: '0' }, 'Indicá un costo mayor que 0.'],
    [{ spareParts: '  ' }, 'Indicá los repuestos o el trabajo realizado.'],
  ]) assert.deepEqual(maintenanceRequest({ ...form, ...change }, '2026-12-23'), { error: message });
});

test('only a corrective maintenance changes the machine status, and only to a different one', () => {
  const repair = { machineId: 'm1', type: 'REPARACION', machineStatus: 'FUERA_SERVICIO' };
  assert.equal(machineStatusChange(repair, 'ACTIVA'), 'FUERA_SERVICIO');
  assert.equal(machineStatusChange({ ...repair, machineStatus: 'ACTIVA' }, 'FUERA_SERVICIO'), 'ACTIVA');
  assert.equal(machineStatusChange(repair, 'FUERA_SERVICIO'), null);
  assert.equal(machineStatusChange({ ...repair, machineStatus: '' }, 'ACTIVA'), null, 'untouched field');
  assert.equal(machineStatusChange({ ...repair, type: 'MANTENIMIENTO' }, 'ACTIVA'), null);
});

test('activities are named as preventive and corrective maintenance', () => {
  assert.equal(MACHINE_ACTIVITY_TYPE_LABELS.MANTENIMIENTO, 'Mantenimiento preventivo');
  assert.equal(MACHINE_ACTIVITY_TYPE_LABELS.REPARACION, 'Mantenimiento correctivo');
});
