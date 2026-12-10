import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';

/** One recorded action. Mirrors the gateway's `AuditEvent`. */
export interface AuditEvent {
  at: string;
  actorUserId: number;
  actorEmail: string;
  action: string;
  targetType: string | null;
  targetId: number | null;
  outcome: 'ok' | 'refused' | 'failed';
  requestIp: string | null;
  /** Scrubbed by the gateway before storage — never contains a token, secret or password. */
  detail: Record<string, unknown>;
}

export interface AuditPage {
  events: AuditEvent[];
  page: number;
  pageSize: number;
  /** The filter this page was read under, echoed back so the UI cannot disagree with it. */
  outcome: 'ok' | 'refused' | 'failed' | null;
  /**
   * Total under the same filter, or -1 when the backend cannot count.
   *
   * -1 is not zero and must never be rendered as a number: the application-log backend keeps no
   * queryable store, so the honest answer is "unknown", not "none".
   */
  total: number;
  /** False when nothing is being kept where it can be read back. */
  durable: boolean;
  backend: string;
  /** Present only when the trail is not durable. */
  notice?: string;
}

export type AuditOutcome = 'ok' | 'refused' | 'failed';

@Injectable({ providedIn: 'root' })
export class SuperAdminAuditService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.api}/superadmin`;

  /**
   * One page of the trail, newest first.
   *
   * The outcome filter is sent to the gateway rather than applied here. Filtering a paged list in
   * the browser would narrow only the page already loaded, so "no refusals" on page 1 would read
   * as "no refusals at all" — the exact wrong conclusion for the one check this page exists to
   * make easy.
   */
  list(page = 1, outcome: AuditOutcome | null = null, pageSize = 50) {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (outcome) params = params.set('outcome', outcome);
    return this.http.get<AuditPage>(`${this.base}/audit`, { params });
  }
}
