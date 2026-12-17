import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeUsage, canManageFleet, machineTypeOptions, MACHINE_TYPE_DEFAULTS, resolveMachineType, NEW_MACHINE_TYPE_OPTION, formatCalendarDay } from '../src/app/dashboard/maquinaria/metrics.ts';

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
