import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminAccounts } from './accounts-list';

const base = `${environment.api}/superadmin/accounts`;

function page(names: string[], total = names.length) {
  return {
    total,
    page: 1,
    pageSize: 25,
    accounts: names.map((name, i) => ({
      id: i + 1,
      name,
      status: 'active',
      domain: null,
      supportEmail: null,
      createdAt: '2026-01-01T00:00:00Z',
      userCount: 1,
      inboxCount: 0,
      conversationCount: 0,
      manageable: true,
    })),
  };
}

describe('SuperAdminAccounts list', () => {
  let fixture: ComponentFixture<SuperAdminAccounts>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SuperAdminAccounts);
    http = TestBed.inject(HttpTestingController);
  });

  it('shows the accounts it is given', async () => {
    http.expectOne(`${base}?page=1`).flush(page(['Acme', 'Globex']));
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Acme');
    expect(text).toContain('Globex');
  });

  it('marks an account the platform app cannot write to', async () => {
    const body = page(['Orphan']);
    body.accounts[0].manageable = false;
    http.expectOne(`${base}?page=1`).flush(body);
    await fixture.whenStable();

    // Said plainly in the list, so the operator does not discover it only when a save fails.
    expect(fixture.nativeElement.textContent).toContain('read-only');
  });

  /**
   * Typing quickly fires several searches. If an earlier, slower response were allowed to land
   * last, the table would show results for a query the box no longer holds.
   */
  it('ignores a slow earlier search that arrives after a later one', async () => {
    http.expectOne(`${base}?page=1`).flush(page([]));
    await fixture.whenStable();

    const list = fixture.componentInstance as unknown as { search(v: string): void };
    list.search('a');
    list.search('ab');

    const first = http.expectOne((r) => r.params.get('q') === 'a');
    const second = http.expectOne((r) => r.params.get('q') === 'ab');

    second.flush(page(['Correct']));
    first.flush(page(['Stale']));
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Correct');
    expect(text).not.toContain('Stale');
  });

  it('reports a gateway failure instead of showing an empty table', async () => {
    http.expectOne(`${base}?page=1`).flush(
      { message: 'No read-only Chatwoot database is configured; set gateway.chatwoot-db.*' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('gateway.chatwoot-db');
  });
});
