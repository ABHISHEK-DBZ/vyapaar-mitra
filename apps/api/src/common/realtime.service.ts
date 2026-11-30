import { Injectable } from '@nestjs/common';
import { Subject, Observable, filter, map } from 'rxjs';

export interface RealtimeEvent {
  id: string;
  tenantId: string;
  outletId?: string | null;
  guestSessionId?: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

@Injectable()
export class RealtimeService {
  private readonly stream$ = new Subject<RealtimeEvent>();

  /**
   * Called strictly AFTER a PostgreSQL transaction commits (or by outbox dispatcher).
   */
  publish(event: RealtimeEvent) {
    this.stream$.next(event);
  }

  subscribeMerchant(tenantId: string, outletId?: string): Observable<MessageEvent> {
    return this.stream$.pipe(
      filter((ev) => ev.tenantId === tenantId && (!outletId || !ev.outletId || ev.outletId === outletId)),
      map((ev) => ({ data: ev }) as MessageEvent),
    );
  }

  subscribeGuest(tenantId: string, guestSessionId: string): Observable<MessageEvent> {
    return this.stream$.pipe(
      filter(
        (ev) =>
          ev.tenantId === tenantId &&
          (ev.guestSessionId === guestSessionId || ev.eventType === 'MENU_AVAILABILITY_UPDATED'),
      ),
      map((ev) => ({ data: ev }) as MessageEvent),
    );
  }
}
