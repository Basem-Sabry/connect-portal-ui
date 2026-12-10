import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface Membership {
  accountId: number;
  accountName: string;
  role: string;
  /**
   * Set on enterprise instances. A membership carrying one is not a plain agent whatever `role`
   * says, so the UI shows it rather than letting the label imply permissions the person exceeds.
   */
  customRoleId: number | null;
}

export interface SuperAdminUser {
  id: number;
  name: string;
  displayName: string | null;
  email: string;
  /** From `users.type` — Chatwoot models super admin as single-table inheritance, not a role. */
  superAdmin: boolean;
  confirmed: boolean;
  createdAt: string;
  memberships: Membership[];
  /** False when the platform app was never granted this user, so writes will be refused. */
  manageable: boolean;
}

export interface UserPage {
  users: SuperAdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImpersonationStarted {
  userId: number;
  name: string;
  email: string;
  accountId: number;
  role: string;
  impersonating: boolean;
  impersonatedBy: string;
}

@Injectable({ providedIn: 'root' })
export class SuperAdminUsersService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.api}/superadmin/users`;

  list(query: string, page: number): Observable<UserPage> {
    let params = new HttpParams().set('page', page);
    if (query.trim()) params = params.set('q', query.trim());
    return this.http.get<UserPage>(this.base, { params });
  }

  get(id: number): Observable<SuperAdminUser> {
    return this.http.get<SuperAdminUser>(`${this.base}/${id}`);
  }

  /**
   * Creates a user — or matches an existing one.
   *
   * Chatwoot's endpoint returns the existing user when the email is already taken, so the
   * response carries `alreadyExisted` to tell the two apart.
   */
  create(fields: { name: string; email: string; password: string; displayName?: string }) {
    return this.http.post<{ id: number; alreadyExisted: boolean }>(this.base, fields);
  }

  update(id: number, fields: Partial<Record<'name' | 'email' | 'displayName', string>>) {
    return this.http.patch<SuperAdminUser>(`${this.base}/${id}`, fields);
  }

  remove(id: number) {
    return this.http.delete<{ message: string }>(`${this.base}/${id}`);
  }

  /** Adds the user to an account, or changes their role in it. Idempotent by account. */
  setMembership(id: number, accountId: number, role: string) {
    return this.http.put<SuperAdminUser>(`${this.base}/${id}/memberships`, { accountId, role });
  }

  removeMembership(id: number, accountId: number) {
    return this.http.delete<SuperAdminUser>(`${this.base}/${id}/memberships/${accountId}`);
  }

  /**
   * Starts viewing Chatwoot as this user.
   *
   * The gateway swaps the session cookie, so after this resolves every request — including the
   * websocket — is made as the target. A full page load is the only honest way to continue:
   * the app's in-memory state belongs to the previous identity.
   */
  impersonate(id: number) {
    return this.http.post<ImpersonationStarted>(`${this.base}/${id}/impersonate`, {});
  }
}
