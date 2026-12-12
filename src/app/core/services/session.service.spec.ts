import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '@env/environment';
import { SessionService } from './session.service';

/**
 * Signing out has to end the document, not just the route.
 *
 * Every cached service in this app is a root singleton that guards its fetch behind a
 * `loaded` flag. A router navigation to /login leaves all of them alive, so the next person
 * to sign in on the tab inherits the previous one's data -- which is how an agent assigned
 * to one inbox was shown all seven an administrator had loaded before them.
 */
describe('SessionService.signOut', () => {
  let service: SessionService;
  let http: HttpTestingController;
  let assign: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SessionService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SessionService);
    http = TestBed.inject(HttpTestingController);

    assign = vi.fn();
    // jsdom cannot assign to window.location, so the call is observed through a stub.
    vi.stubGlobal('location', { assign, pathname: '/inbox' });
  });

  it('tells the gateway to end the session', async () => {
    const done = service.signOut();
    http.expectOne(`${environment.auth}/logout`).flush(null);
    await done;

    http.verify();
  });

  it('reloads the document so no cached service outlives the user', async () => {
    const done = service.signOut();
    http.expectOne(`${environment.auth}/logout`).flush(null);
    await done;

    expect(assign).toHaveBeenCalledWith('/login');
  });

  it('still ends the session locally when the gateway cannot be reached', async () => {
    const done = service.signOut();
    http.expectOne(`${environment.auth}/logout`).error(new ProgressEvent('network'));
    await done;

    expect(service.currentUser()).toBeNull();
    // The reload matters more here, not less: a failed logout must not leave the previous
    // user's inboxes and contacts loaded for whoever signs in next.
    expect(assign).toHaveBeenCalledWith('/login');
  });

});
