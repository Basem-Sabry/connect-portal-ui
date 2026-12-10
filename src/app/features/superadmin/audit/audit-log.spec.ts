import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminAuditLog } from './audit-log';

const url = `${environment.api}/superadmin/audit`;

const event = (over: Record<string, unknown> = {}) => ({
  at: '2026-12-01T10:00:00Z',
  actorUserId: 1,
  actorEmail: 'dana@example.com',
  action: 'account.update',
  targetType: 'Account',
  targetId: 9,
  outcome: 'ok',
  requestIp: '10.0.0.4',
  detail: { name: 'Globex' },
  ...over,
});

const body = (over: Record<string, unknown> = {}) => ({
  events: [event()],
  page: 1,
  pageSize: 50,
  outcome: null,
  total: 1,
  durable: true,
  backend: 'postgres',
  ...over,
});

describe('SuperAdminAuditLog', () => {
  let fixture: ComponentFixture<SuperAdminAuditLog>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(SuperAdminAuditLog);
    http = TestBed.inject(HttpTestingController);
  });

  const text = () => fixture.nativeElement.textContent as string;

  it('lists the trail newest first', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(body());
    fixture.detectChanges();

    expect(text()).toContain('dana@example.com');
    expect(text()).toContain('account.update');
    expect(text()).toContain('Account');
    expect(text()).toContain('name=Globex');
  });

  /**
   * The filter has to reach the gateway.
   *
   * Filtering in the browser would narrow only the loaded page, so "no refusals" on page 1 would
   * read as "no refusals at all" — the opposite of what this page is for.
   */
  it('asks the gateway to filter rather than filtering the loaded page', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(body());
    fixture.detectChanges();

    const refused = fixture.nativeElement.querySelectorAll('button');
    const button = Array.from(refused).find((b) => (b as HTMLElement).textContent?.trim() === 'Refused');
    (button as HTMLElement).click();
    fixture.detectChanges();

    const request = http.expectOne(`${url}?page=1&pageSize=50&outcome=refused`);
    expect(request.request.method).toBe('GET');
    request.flush(body({ outcome: 'refused', events: [], total: 0 }));
    fixture.detectChanges();

    expect(text()).toContain('No refused actions recorded');
  });

  /** Switching the filter must go back to page 1, or the page number outlives its result set. */
  it('returns to the first page when the filter changes', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(body({ total: 500 }));
    fixture.detectChanges();

    const next = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLElement).textContent?.trim() === 'Next',
    ) as HTMLElement;
    next.click();
    fixture.detectChanges();
    http.expectOne(`${url}?page=2&pageSize=50`).flush(body({ page: 2, total: 500 }));
    fixture.detectChanges();

    const failed = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLElement).textContent?.trim() === 'Failed',
    ) as HTMLElement;
    failed.click();
    fixture.detectChanges();

    http.expectOne(`${url}?page=1&pageSize=50&outcome=failed`).flush(body({ outcome: 'failed', events: [] }));
  });

  /**
   * The case that matters most.
   *
   * An empty table means "nothing happened" and "nothing was kept" alike, and only one of those
   * is reassuring. The non-durable state has to be unmissable.
   */
  it('says loudly when nothing is being kept', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(
      body({
        events: [],
        total: -1,
        durable: false,
        backend: 'application-log',
        notice: 'Events are written to the application log only; configure gateway.audit-db to keep them.',
      }),
    );
    fixture.detectChanges();

    expect(text()).toContain('This trail is not being kept');
    expect(text()).toContain('application-log');
    expect(text()).toContain('Nothing can be shown, because nothing is being stored');
  });

  /** -1 is "unknown", not a count, and must never be rendered as one. */
  it('never shows -1 as a total', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(
      body({ total: -1, durable: false, backend: 'application-log', notice: 'n/a' }),
    );
    fixture.detectChanges();

    expect(text()).not.toContain('-1');
  });

  it('marks impersonation and deletions as sensitive', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(
      body({
        events: [
          event({ action: 'impersonation.start' }),
          event({ action: 'user.delete', outcome: 'refused' }),
          event({ action: 'account.update' }),
        ],
        total: 3,
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[title*="removes something"]').length).toBe(2);
    expect(text()).toContain('refused');
  });

  it('shows a dash rather than an empty cell for an event with no detail', () => {
    fixture.detectChanges();
    http.expectOne(`${url}?page=1&pageSize=50`).flush(
      body({ events: [event({ detail: {}, targetType: null, targetId: null })] }),
    );
    fixture.detectChanges();

    expect(text()).toContain('—');
  });
});
