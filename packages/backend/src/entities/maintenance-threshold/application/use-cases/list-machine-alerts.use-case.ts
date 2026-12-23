import { AlertMachineReaderPort, AlertServiceReaderPort, AlertUsageReaderPort, ThresholdRepositoryPort } from '../threshold.ports';
import { validScope } from '../threshold.validation';

/**
 * Usage of every machine against the limits of its type (R021). The limits
 * apply to the usage since the last maintenance, so registering one clears the
 * alert; the lifetime totals are kept next to it.
 */
export class ListMachineAlertsUseCase {
  constructor(
    private readonly machines: AlertMachineReaderPort,
    private readonly thresholds: ThresholdRepositoryPort,
    private readonly usages: AlertUsageReaderPort,
    private readonly services: AlertServiceReaderPort,
  ) {}
  async execute(companyId: string) {
    const company = validScope(companyId, 'companyId');
    const [machines, thresholds, totals, services] = await Promise.all([
      this.machines.findAllByCompanyId(company),
      this.thresholds.findAll(company),
      this.usages.totalsForCompany(company),
      this.services.lastServices(company),
    ]);
    const totalsSinceService = await this.usages.totalsSinceService(company, services);
    // Machine types are free text: compare trimmed and case-insensitively so a
    // threshold configured as "Tractor" still applies to a machine typed "tractor".
    const typeKey = (value: string) => value.trim().toLocaleLowerCase('es');
    const limitsByType = new Map(
      thresholds
        .filter(row => row.companyId === company && row.machineType.trim())
        .map(row => [typeKey(row.machineType), row]),
    );
    const totalsByMachine = new Map(totals.map(row => [row.machineId, row]));
    const sinceServiceByMachine = new Map(totalsSinceService.map(row => [row.machineId, row]));
    const serviceDates = new Map(services.map(row => [row.machineId, row.date]));
    return machines.filter(machine => machine.companyId === company).map(machine => {
      const limits = machine.type && machine.type.trim()
        ? limitsByType.get(typeKey(machine.type))
        : undefined;
      const usage = totalsByMachine.get(machine.id);
      const usageHours = usage?.usageHours ?? 0;
      const hectares = usage?.hectares ?? 0;
      const lastServiceAt = serviceDates.get(machine.id) ?? null;
      // Never serviced: everything it worked counts.
      const counter = lastServiceAt ? sinceServiceByMachine.get(machine.id) : usage;
      const hoursSinceService = counter?.usageHours ?? 0;
      const hectaresSinceService = counter?.hectares ?? 0;
      const hoursLimit = limits?.hoursLimit ?? null;
      const hectaresLimit = limits?.hectaresLimit ?? null;
      const reasons: Array<'HOURS' | 'HECTARES'> = [];
      if (hoursLimit !== null && hoursSinceService >= hoursLimit) reasons.push('HOURS');
      if (hectaresLimit !== null && hectaresSinceService >= hectaresLimit) reasons.push('HECTARES');
      return {
        ...machine,
        usageHours,
        hectares,
        hoursSinceService,
        hectaresSinceService,
        lastServiceAt,
        hoursLimit,
        hectaresLimit,
        due: reasons.length > 0,
        reasons,
      };
    });
  }
}
