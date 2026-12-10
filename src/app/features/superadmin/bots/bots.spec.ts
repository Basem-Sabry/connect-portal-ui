import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminBotDetail } from './bot-detail';
import { SuperAdminBotsList } from './bots-list';

const base = `${environment.api}/superadmin/agent-bots`;

function bot(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    name: 'Triage bot',
    description: 'Routes new chats',
    outgoingUrl: 'https://bots.example.com/hook',
    botType: 'webhook',
    accountId: 1,
    accountName: 'Acme',
    global: false,
    createdAt: '2026-01-01T00:00:00Z',
    manageable: true,
    ...overrides,
  };
}

describe('SuperAdminBotsList', () => {
  let fixture: ComponentFixture<SuperAdminBotsList>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SuperAdminBotsList);
    http = TestBed.inject(HttpTestingController);
  });

  it('lists the bots it is given', async () => {
    http.expectOne(base).flush([bot()]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Triage bot');
    expect(fixture.nativeElement.textContent).toContain('https://bots.example.com/hook');
  });

  /** A bot with no account behaves differently; rendering a blank cell would hide that. */
  it('names an account-less bot instance-wide rather than leaving it blank', async () => {
    http.expectOne(base).flush([bot({ accountId: null, accountName: null, global: true })]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('instance-wide');
  });

  it('flags a bot the platform app cannot manage', async () => {
    http.expectOne(base).flush([bot({ manageable: false })]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('read-only');
  });

  it('says so when there are no bots at all', async () => {
    http.expectOne(base).flush([]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('No agent bots yet');
  });
});

describe('SuperAdminBotDetail', () => {
  let fixture: ComponentFixture<SuperAdminBotDetail>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SuperAdminBotDetail);
    fixture.componentRef.setInput('id', '5');
    // ngOnInit, and so the initial load, only runs on the first change-detection pass.
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
  });

  /** The first load must not ask for the credential. */
  it('loads without requesting the token', async () => {
    const request = http.expectOne(`${base}/5`);
    expect(request.request.params.has('withToken')).toBe(false);

    request.flush(bot());
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Reveal token');
  });

  it('fetches and shows the token only when asked', async () => {
    http.expectOne(`${base}/5`).flush(bot());
    await fixture.whenStable();

    fixture.nativeElement.querySelectorAll('button').forEach((b: HTMLButtonElement) => {
      if (b.textContent?.includes('Reveal token')) b.click();
    });
    await fixture.whenStable();

    const reveal = http.expectOne((r) => r.url === `${base}/5` && r.params.get('withToken') === 'true');
    reveal.flush(bot({ accessToken: 'bot-secret-value' }));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('bot-secret-value');
  });

  /** Hiding has to drop it from memory too, not just from the screen. */
  it('forgets the token when hidden', async () => {
    http.expectOne(`${base}/5`).flush(bot({ accessToken: 'bot-secret-value' }));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('bot-secret-value');

    fixture.componentInstance.hideToken();
    await fixture.whenStable();

    expect(fixture.componentInstance.bot()?.accessToken).toBeUndefined();
    expect(fixture.nativeElement.textContent).not.toContain('bot-secret-value');
  });

  it('explains why a token is unavailable instead of showing an empty box', async () => {
    http.expectOne(`${base}/5`).flush(bot({ tokenUnavailable: 'Run the permissibles backfill.' }));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Run the permissibles backfill.');
  });

  /** Deleting a bot is immediate, so it must not happen on one click. */
  it('asks before deleting', async () => {
    http.expectOne(`${base}/5`).flush(bot());
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('cannot be undone');
    expect(fixture.nativeElement.textContent).not.toContain('Yes, delete');

    fixture.componentInstance.confirmingDelete.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Yes, delete Triage bot');
  });

  it('hides the edit and delete controls for an unmanageable bot', async () => {
    http.expectOne(`${base}/5`).flush(bot({ manageable: false }));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('refuse any change');
    expect(fixture.nativeElement.textContent).not.toContain('Delete bot');
  });
});
