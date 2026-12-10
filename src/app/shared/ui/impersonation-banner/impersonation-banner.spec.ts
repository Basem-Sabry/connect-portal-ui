import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '@env/environment';
import { SessionService } from '../../../core/services/session.service';
import { ImpersonationBanner } from './impersonation-banner';

/**
 * The banner is the only thing that tells an operator they are acting as somebody else, so the
 * properties worth pinning are that it appears exactly when it should and that its way out
 * handles the one failure that can actually happen — the operator's own session expiring while
 * they are inside the impersonation.
 */
describe('ImpersonationBanner', () => {
  let fixture: ComponentFixture<ImpersonationBanner>;
  let http: HttpTestingController;
  let assign: ReturnType<typeof vi.fn>;

  function setUp(session: Partial<Record<string, unknown>>) {
    const stub = {
      impersonating: () => session['impersonating'] ?? false,
      name: () => session['name'] ?? '',
      email: () => session['email'] ?? '',
      impersonatedBy: () => session['impersonatedBy'] ?? null,
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: stub },
      ],
    });

    fixture = TestBed.createComponent(ImpersonationBanner);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  beforeEach(() => {
    assign = vi.fn();
    // jsdom cannot assign to window.location, so the call is observed through a stub.
    vi.stubGlobal('location', { assign, pathname: '/inbox' });
  });

  it('stays out of the way on an ordinary session', () => {
    setUp({ impersonating: false });
    expect(fixture.nativeElement.textContent).not.toContain('Viewing as');
  });

  it('names both identities when impersonating', () => {
    setUp({
      impersonating: true,
      name: 'Sam',
      email: 'sam@example.com',
      impersonatedBy: 'dana@example.com',
    });

    const text = fixture.nativeElement.textContent;
    // Both, deliberately: who is being viewed, and whose authority is doing the viewing.
    expect(text).toContain('Viewing as Sam');
    expect(text).toContain('sam@example.com');
    expect(text).toContain('dana@example.com');
  });

  it('returns to the super admin surface when the exit succeeds', async () => {
    setUp({ impersonating: true, name: 'Sam', email: 'sam@example.com' });

    (fixture.componentInstance as unknown as { stop(): void }).stop();

    http.expectOne(`${environment.api}/auth/stop-impersonation`).flush({
      stopped: true,
      returnedTo: { userId: 1, email: 'dana@example.com' },
    });
    await fixture.whenStable();

    expect(assign).toHaveBeenCalledWith('/superadmin/users');
  });

  /**
   * A 410 means there is no session to go back to. Showing an error beside a button that cannot
   * ever work would leave the operator stuck inside somebody else's account.
   */
  it('sends the operator to sign in when their own session expired meanwhile', async () => {
    setUp({ impersonating: true, name: 'Sam', email: 'sam@example.com' });

    (fixture.componentInstance as unknown as { stop(): void }).stop();

    http.expectOne(`${environment.api}/auth/stop-impersonation`).flush(
      { message: 'Your super admin session expired while you were impersonating.' },
      { status: 410, statusText: 'Gone' },
    );
    await fixture.whenStable();

    expect(assign).toHaveBeenCalledWith('/login');
  });

  it('reports any other failure in place rather than navigating away', async () => {
    setUp({ impersonating: true, name: 'Sam', email: 'sam@example.com' });

    (fixture.componentInstance as unknown as { stop(): void }).stop();

    http.expectOne(`${environment.api}/auth/stop-impersonation`).flush(
      { message: 'Cannot reach the gateway.' },
      { status: 500, statusText: 'Server Error' },
    );
    await fixture.whenStable();

    expect(assign).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Cannot reach the gateway.');
  });
});
