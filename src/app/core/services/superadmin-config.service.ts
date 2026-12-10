import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';

export interface AgentBot {
  id: number;
  name: string;
  description: string | null;
  outgoingUrl: string | null;
  botType: string;
  accountId: number | null;
  accountName: string | null;
  /** A bot with no account is instance-wide — materially different, not a blank field. */
  global: boolean;
  createdAt: string;
  manageable: boolean;
  /** Present only when explicitly requested, and only on the detail endpoint. */
  accessToken?: string;
  /** Set instead of `accessToken` when the token could not be fetched, with the reason. */
  tokenUnavailable?: string;
}

export interface InstanceSetting {
  name: string;
  /** Chatwoot's `locked = false` scope. A locked config cannot be changed even there. */
  editable: boolean;
  /** Changing it has no effect until the Chatwoot process restarts. */
  restartRequired: boolean;
  /** True when the gateway deliberately did not read the value. */
  masked: boolean;
  value?: string | null;
}

export interface InstanceSettingsPage {
  settings: InstanceSetting[];
  total: number;
  editableCount: number;
  maskedCount: number;
  editInChatwootUrl: string;
  readOnlyReason: string;
  maskingReason: string;
}

export interface PlatformAppsPage {
  apps: {
    id: number;
    name: string;
    createdAt: string;
    grantedAccounts: number;
    grantedUsers: number;
  }[];
  manageInChatwootUrl: string;
  readOnlyReason: string;
}

@Injectable({ providedIn: 'root' })
export class SuperAdminConfigService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.api}/superadmin`;

  bots() {
    return this.http.get<AgentBot[]>(`${this.base}/agent-bots`);
  }

  /**
   * One bot. `withToken` is opt-in because the token is a credential: an ordinary page load —
   * or a screenshot of one — should not carry it, and the gateway logs every reveal.
   */
  bot(id: number, withToken = false) {
    const params = withToken ? new HttpParams().set('withToken', 'true') : undefined;
    return this.http.get<AgentBot>(`${this.base}/agent-bots/${id}`, { params });
  }

  createBot(fields: { name: string; outgoingUrl: string; description?: string; accountId?: number | null }) {
    return this.http.post<{ id: number }>(`${this.base}/agent-bots`, fields);
  }

  updateBot(id: number, fields: Partial<Record<'name' | 'description' | 'outgoingUrl', string>>) {
    return this.http.patch<AgentBot>(`${this.base}/agent-bots/${id}`, fields);
  }

  deleteBot(id: number) {
    return this.http.delete<void>(`${this.base}/agent-bots/${id}`);
  }

  settings() {
    return this.http.get<InstanceSettingsPage>(`${this.base}/settings`);
  }

  platformApps() {
    return this.http.get<PlatformAppsPage>(`${this.base}/platform-apps`);
  }
}
