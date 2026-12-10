import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminStatus } from './superadmin-status';

const url = `${environment.api}/superadmin/instance`;

function instance(overrides: Record<string, unknown> = {}) {
  return {
    chatwoot: { reachable: true, version: '4.18.0', queueServices: 'ok', dataServices: 'ok' },
    database: {
      configured: true,
      reachable: true,
      serverVersion: '16.15',
      latestAppliedMigration: '20260831000000',
      appliedMigrationCount: 180,
    },
    gateway: { platformApiConfigured: false, readOnlyDbConfigured: true },
    unavailableMetrics: [{ metric: 'Sidekiq queue depth', reason: 'It lives in Redis.' }],
    ...overrides,
  };
}

describe('SuperAdminStatus', () => {
  let fixture: ComponentFixture<SuperAdminStatus>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(SuperAdminStatus);
    http = TestBed.inject(HttpTestingController);
  });

  it('reports version and both service checks', async () => {
    http.expectOne(url).flush(instance());
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('4.18.0');
    expect(text).toContain('16.15');
  });

  /** The page that exists to report an outage must load during one. */
  it('reports an unreachable Chatwoot without losing the database section', async () => {
    http.expectOne(url).flush(
      instance({ chatwoot: { reachable: false, error: 'Connection refused' } }),
    );
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Connection refused');
    expect(text).toContain('16.15');
  });

  it('says what an unconfigured platform API costs', async () => {
    http.expectOne(url).flush(instance());
    await fixture.whenStable();

    // Not just "Not configured" — the consequence, which is what the operator needs.
    expect(fixture.nativeElement.textContent).toContain('503');
  });

  /** A shorter page than Chatwoot's must explain itself, or it reads as a fault. */
  it('lists the metrics it cannot show, with reasons', async () => {
    http.expectOne(url).flush(instance());
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Not shown here');
    expect(text).toContain('Sidekiq queue depth');
    expect(text).toContain('It lives in Redis.');
  });
});
