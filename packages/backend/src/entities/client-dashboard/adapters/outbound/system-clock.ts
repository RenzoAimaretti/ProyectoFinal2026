import { Injectable } from '@nestjs/common';
import type { ClientDashboardClockPort } from '../../application/client-dashboard.ports';

@Injectable()
export class ClientDashboardSystemClock implements ClientDashboardClockPort {
  now(): Date {
    return new Date();
  }
}
