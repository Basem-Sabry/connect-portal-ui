import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';

export interface DayPoint {
  day: string;
  conversations: number;
}

export interface DashboardStats {
  accounts: number;
  users: number;
  inboxes: number;
  conversations: number;
  /**
   * True when the conversation figure came from Postgres' planner statistics rather than a real
   * count — which is what Chatwoot itself does, because an exact count scans the whole table.
   * Shown in the UI: a number presented as exact when it is not invites someone to reconcile it
   * against a report and conclude the system is broken.
   */
  conversationsEstimated: boolean;
  conversationsByDay: DayPoint[];
  computedAt: string;
}

export interface UnavailableMetric {
  metric: string;
  reason: string;
}

export interface InstanceStatus {
  chatwoot: {
    reachable: boolean;
    version?: string | null;
    queueServices?: string | null;
    dataServices?: string | null;
    reportedAt?: string | null;
    error?: string;
  };
  database: {
    configured: boolean;
    reachable: boolean;
    serverVersion?: string;
    latestAppliedMigration?: string;
    appliedMigrationCount?: number;
    detail?: string;
  };
  gateway: { platformApiConfigured: boolean; readOnlyDbConfigured: boolean };
  unavailableMetrics: UnavailableMetric[];
}

@Injectable({ providedIn: 'root' })
export class SuperAdminDashboardService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.api}/superadmin`;

  stats() {
    return this.http.get<DashboardStats>(`${this.base}/dashboard`);
  }

  /** Drops the gateway's 30-minute cache and recomputes. */
  refresh() {
    return this.http.post<DashboardStats>(`${this.base}/dashboard/refresh`, {});
  }

  instance() {
    return this.http.get<InstanceStatus>(`${this.base}/instance`);
  }
}
