import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminSettings } from './instance-settings';

const settingsUrl = `${environment.api}/superadmin/settings`;
const appsUrl = `${environment.api}/superadmin/platform-apps`;

const settingsBody = {
  total: 3,
  editableCount: 2,
  maskedCount: 1,
  editInChatwootUrl: 'https://chat.example.com/super_admin/settings',
  readOnlyReason: 'Editing stays in Chatwoot because of the cache bust.',
  maskingReason: 'This table holds the instance credentials.',
  settings: [
    { name: 'ENABLE_ACCOUNT_SIGNUP', editable: true, restartRequired: false, masked: false, value: 'false' },
    { name: 'BRAND_NAME', editable: true, restartRequired: false, masked: false, value: 'Chatwoot' },
    { name: 'FB_APP_SECRET', editable: false, restartRequired: false, masked: true, value: null },
  ],
};

const appsBody = {
  apps: [{ id: 1, name: 'Connect By Etisalat', createdAt: '2026-01-01T00:00:00Z', grantedAccounts: 2, grantedUsers: 4 }],
  manageInChatwootUrl: 'https://chat.example.com/super_admin/platform_apps',
  readOnlyReason: 'A platform app token is instance-wide.',
};

describe('SuperAdminSettings', () => {
  let fixture: ComponentFixture<SuperAdminSettings>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(SuperAdminSettings);
    http = TestBed.inject(HttpTestingController);
  });

  function flushBoth() {
    http.expectOne(settingsUrl).flush(settingsBody);
    http.expectOne(appsUrl).flush(appsBody);
  }

  it('shows the settings and their counts', async () => {
    flushBoth();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('BRAND_NAME');
    expect(fixture.nativeElement.textContent).toContain('Chatwoot');
    expect(fixture.nativeElement.textContent).toContain('3 settings');
    expect(fixture.nativeElement.textContent).toContain('1 values withheld');
  });

  /** The point of the page: a withheld value must read as withheld, not as empty. */
  it('shows a withheld value as a dash and never its content', async () => {
    flushBoth();
    await fixture.whenStable();

    const row = [...fixture.nativeElement.querySelectorAll('tr')].find((tr: HTMLElement) =>
      tr.textContent?.includes('FB_APP_SECRET'),
    ) as HTMLElement;

    expect(row).toBeTruthy();
    expect(row.textContent).toContain('—');
    expect(row.textContent).toContain('locked');
  });

  it('says why it is read-only and where to edit instead', async () => {
    flushBoth();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('cache bust');
    expect(fixture.nativeElement.textContent).toContain('instance credentials');

    const link = [...fixture.nativeElement.querySelectorAll('a')].find((a: HTMLAnchorElement) =>
      a.textContent?.includes('Edit in Chatwoot'),
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://chat.example.com/super_admin/settings');
  });

  it('filters by name without another request', async () => {
    flushBoth();
    await fixture.whenStable();

    fixture.componentInstance.query.set('BRAND');
    await fixture.whenStable();

    expect(fixture.componentInstance.visible().map((s) => s.name)).toEqual(['BRAND_NAME']);
    http.verify();
  });

  it('can hide the settings whose values are withheld', async () => {
    flushBoth();
    await fixture.whenStable();

    fixture.componentInstance.shownOnly.set(true);
    await fixture.whenStable();

    expect(fixture.componentInstance.visible().map((s) => s.name))
      .toEqual(['ENABLE_ACCOUNT_SIGNUP', 'BRAND_NAME']);
  });

  it('lists platform apps with their grant counts', async () => {
    flushBoth();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Connect By Etisalat');
    expect(fixture.nativeElement.textContent).toContain('instance-wide');
  });

  /** Two independent requests: one failing must not blank the other panel. */
  it('still shows the settings when platform apps fail', async () => {
    http.expectOne(settingsUrl).flush(settingsBody);
    http.expectOne(appsUrl).flush({ message: 'nope' }, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('BRAND_NAME');
    expect(fixture.nativeElement.textContent).toContain('nope');
  });
});
