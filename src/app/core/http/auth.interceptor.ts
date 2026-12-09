import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '@env/environment';
import { SessionService } from '../services/session.service';

/**
 * Sends the gateway's session cookie, and reacts to it going stale.
 *
 * There is no token to attach: authentication is an HttpOnly cookie the browser holds and
 * JavaScript cannot read. The only thing needed is `withCredentials`, which browsers require
 * before sending cookies cross-origin — and the gateway on :8081 IS cross-origin from this app.
 *
 * Without this flag every call silently arrives unauthenticated and comes back 401.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.gatewayOrigin)) {
    return next(req);
  }

  const session = inject(SessionService);

  return next(req.clone({ withCredentials: true })).pipe(
    tap({
      error: (err: unknown) => {
        const status = (err as { status?: number })?.status;
        // Session expired or revoked server-side. Clear local state so the guards redirect
        // instead of the UI sitting on a dead session retrying forever.
        if (status === 401 && !req.url.includes('/api/auth/')) {
          session.clearLocalState();
        }
      },
    }),
  );
};
