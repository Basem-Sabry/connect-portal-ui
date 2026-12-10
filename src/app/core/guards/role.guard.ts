import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { SessionService } from '../services/session.service';

/**
 * Route guards.
 *
 * These CANNOT decide synchronously any more: the session lives in an HttpOnly cookie the
 * browser will not show us, so after a reload the only way to know whether we are signed in is
 * to ask the gateway. `SessionService.restore()` caches the answer, so several guards firing at
 * once share a single request.
 *
 * The agent/admin split now comes from the real Chatwoot role rather than a choice on the login
 * screen, so a non-administrator cannot reach /admin by typing the URL.
 */
export const agentGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);

  return session.restore().pipe(
    map(() => {
      // Administrators are agents too in Chatwoot - they work conversations as well as manage
      // the account - so they are allowed into the inbox rather than bounced to /admin.
      if (session.isSignedIn()) return true;
      return router.parseUrl('/login');
    }),
  );
};

/**
 * Guards the super admin surface, which spans every tenant rather than one account.
 *
 * This is a convenience, not the security boundary. The gateway refuses any super admin request
 * whose session is not flagged, so a user who edits the URL reaches a page that can load no data.
 * The guard exists so they get a sensible redirect instead of a screen full of 403s.
 *
 * A signed-in non-super-admin goes to their inbox rather than to /login: they ARE signed in, and
 * bouncing them to a login form would suggest their session had expired.
 */
export const superAdminGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);

  return session.restore().pipe(
    map(() => {
      if (session.isSuperAdmin()) return true;
      if (session.isSignedIn()) return router.parseUrl('/inbox');
      return router.parseUrl('/login');
    }),
  );
};

export const adminGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);

  return session.restore().pipe(
    map(() => {
      const view = session.view();
      if (view === 'admin') return true;
      if (view === 'agent') return router.parseUrl('/inbox');
      return router.parseUrl('/login');
    }),
  );
};
