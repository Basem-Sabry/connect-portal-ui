import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminDashboard } from './superadmin-dashboard';

const base = `${environment.api}/superadmin`;

function stats(overrides: Record<string, unknown> = {}) {
  return {
    accounts: 2,
    users: 4,
    inboxes: 7,
    conversations: 23,
    conversationsEstimated: true,
    conversationsByDay: [
      { day: '2026-12-08', conversations: 0 },
      { day: '2026-12-09', conversations: 10 },
      { day: '2026-12-10', conversations: 1 },
    ],
    computedAt: '2026-12-10T16:00:00Z',
    ...overrides,
  };
}

describe('SuperAdminDashboard', () => {
  let fixture: ComponentFixture<SuperAdminDashboard>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SuperAdminDashboard);
    http = TestBed.inject(HttpTestingController);
  });

  it('shows the four instance counts', async () => {
    http.expectOne(`${base}/dashboard`).flush(stats());
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Accounts');
    expect(text).toContain('23');
  });

  /**
   * Chatwoot's conversation figure is a planner estimate, not a count. Rendering it as exact
   * invites someone to reconcile it against a report and conclude the system is wrong.
   */
  it('marks the conversation count as an estimate when it is one', async () => {
    http.expectOne(`${base}/dashboard`).flush(stats());
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('estimated');
  });

  it('does not mark it when the count is exact', async () => {
    http.expectOne(`${base}/dashboard`).flush(stats({ conversationsEstimated: false }));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain('estimated');
  });

  /** A one-conversation day must not be drawn as a sub-pixel bar — that reads as zero. */
  it('gives a non-zero day a visible bar and a zero day none', async () => {
    http.expectOne(`${base}/dashboard`).flush(stats());
    await fixture.whenStable();

    const bars = (fixture.componentInstance as unknown as {
      bars(): { day: string; height: number }[];
    }).bars();

    expect(bars.find((b) => b.day === '2026-12-09')!.height).toBeGreaterThan(0);
    expect(bars.find((b) => b.day === '2026-12-10')!.height).toBeGreaterThanOrEqual(2);
    expect(bars.find((b) => b.day === '2026-12-08')!.height).toBe(0);
  });

  it('says so instead of drawing an empty chart when nothing happened', async () => {
    http.expectOne(`${base}/dashboard`).flush(
      stats({ conversationsByDay: [{ day: '2026-12-10', conversations: 0 }] }),
    );
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('No conversations were started');
  });

  it('recomputes through the refresh endpoint rather than re-reading the cache', async () => {
    http.expectOne(`${base}/dashboard`).flush(stats());
    await fixture.whenStable();

    (fixture.componentInstance as unknown as { refresh(): void }).refresh();

    const request = http.expectOne(`${base}/dashboard/refresh`);
    expect(request.request.method).toBe('POST');
    request.flush(stats({ accounts: 3 }));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('3');
  });

  it('reports a missing read-only database rather than showing zeroes', async () => {
    http.expectOne(`${base}/dashboard`).flush(
      { message: 'No read-only Chatwoot database is configured; set gateway.chatwoot-db.*' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('gateway.chatwoot-db');
    // Zeroes would be a claim about the instance; this is a claim about the gateway.
    expect(text).not.toContain('Accounts');
  });
});
