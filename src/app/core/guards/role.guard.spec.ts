import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { superAdminGuard } from './role.guard';
import { SessionService } from '../services/session.service';

/**
 * Stand-in for SessionService. `restore()` is what the real guard awaits before deciding, since
 * after a page reload the session lives in an HttpOnly cookie the app cannot read.
 */
class FakeSession {
  readonly isSuperAdmin = signal(false);
  readonly isSignedIn = signal(false);
  restore = () => of(null);
}

async function run(session: FakeSession): Promise<true | UrlTree> {
  TestBed.configureTestingModule({
    providers: [{ provide: SessionService, useValue: session }],
  });

  const result = TestBed.runInInjectionContext(() =>
    superAdminGuard(null as never, null as never),
  );
  return (await firstValueFrom(result as never)) as true | UrlTree;
}

describe('superAdminGuard', () => {
  it('admits a super admin', async () => {
    const session = new FakeSession();
    session.isSignedIn.set(true);
    session.isSuperAdmin.set(true);

    expect(await run(session)).toBe(true);
  });

  /**
   * A signed-in non-super-admin goes to their inbox, NOT to /login. They are signed in, and a
   * login form would wrongly suggest their session had expired — sending them round a loop that
   * signing in again can never resolve.
   */
  it('sends a signed-in ordinary user to the inbox rather than to login', async () => {
    const session = new FakeSession();
    session.isSignedIn.set(true);
    session.isSuperAdmin.set(false);

    const result = await run(session);
    expect(result).not.toBe(true);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/inbox');
  });

  it('sends an unauthenticated visitor to login', async () => {
    const session = new FakeSession();

    const result = await run(session);
    expect(result).not.toBe(true);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/login');
  });

  /**
   * An administrator of an account is still not a super admin: Chatwoot stores super admin on
   * the user row, while `administrator` is a role on one membership.
   */
  it('refuses an account administrator who is not a super admin', async () => {
    const session = new FakeSession();
    session.isSignedIn.set(true);
    session.isSuperAdmin.set(false);

    expect(await run(session)).not.toBe(true);
  });
});
