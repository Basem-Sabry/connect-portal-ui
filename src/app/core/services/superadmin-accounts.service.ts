import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** One account as the super admin list returns it. Counts come from the database. */
export interface SuperAdminAccount {
  id: number;
  name: string;
  status: string;
  domain: string | null;
  supportEmail: string | null;
  createdAt: string;
  userCount: number;
  inboxCount: number;
  conversationCount: number;
  /**
   * False when the account is not registered with the platform app, so Chatwoot will refuse
   * any write to it. It is still readable, and saying so up front is kinder than letting the
   * operator discover it only when a save fails.
   */
  manageable: boolean;
  /** Present only on the detail response, and only when the account is manageable. */
  locale?: string | null;
  features?: Record<string, boolean>;
  limits?: Record<string, unknown>;
  enrichmentFailed?: boolean;
}

export interface AccountPage {
  accounts: SuperAdminAccount[];
  total: number;
  page: number;
  pageSize: number;
}

/** Writes are relayed by the gateway to Chatwoot's Platform API; nothing here touches a token. */
@Injectable({ providedIn: 'root' })
export class SuperAdminAccountsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.api}/superadmin/accounts`;

  list(query: string, page: number): Observable<AccountPage> {
    let params = new HttpParams().set('page', page);
    if (query.trim()) params = params.set('q', query.trim());
    return this.http.get<AccountPage>(this.base, { params });
  }

  get(id: number): Observable<SuperAdminAccount> {
    return this.http.get<SuperAdminAccount>(`${this.base}/${id}`);
  }

  create(fields: { name: string; locale?: string; domain?: string; supportEmail?: string }) {
    return this.http.post<{ id: number }>(this.base, fields);
  }

  /** Send only what changed: the gateway forwards exactly these keys and no others. */
  update(id: number, fields: Partial<Record<'name' | 'locale' | 'domain' | 'supportEmail' | 'status', string>>) {
    return this.http.patch<SuperAdminAccount>(`${this.base}/${id}`, fields);
  }

  /** Resolves when Chatwoot has ACCEPTED the deletion; the work happens in a background job. */
  remove(id: number) {
    return this.http.delete<{ message: string }>(`${this.base}/${id}`);
  }
}
