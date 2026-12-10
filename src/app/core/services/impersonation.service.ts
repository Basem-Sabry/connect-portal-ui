import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';

/**
 * Ending an impersonation.
 *
 * Separate from `SuperAdminUsersService` because it is called from a session that is **not** a
 * super admin one: the gateway exposes the exit outside `/api/superadmin/**` precisely so that
 * the guard cannot strand the operator inside the impersonation.
 */
@Injectable({ providedIn: 'root' })
export class ImpersonationService {
  private readonly http = inject(HttpClient);

  stop() {
    return this.http.post<{ stopped: boolean; returnedTo: { userId: number; email: string } }>(
      // Through environment.api, not a bare path: the gateway is a different origin in
      // every environment but the dev proxy.
      `${environment.api}/auth/stop-impersonation`,
      {},
    );
  }
}
