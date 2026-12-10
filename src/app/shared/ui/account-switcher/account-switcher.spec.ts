import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccountSwitcher } from './account-switcher';
import { SessionService, SessionView } from '../../../core/services/session.service';

type Membership = { id: number; name: string; role: string };

/**
 * A hand-rolled stand-in rather than a mocking library, because the component reads SIGNALS off
 * the service. A plain stub returning fixed values would not re-render when they change, which is
 * exactly the behaviour these tests are about.
 *
 * `switchAccount` mirrors the real one: on success it moves the session onto the new account, so
 * `view()` afterwards reflects the role of the account switched TO, not the one left behind.
 */
class FakeSession {
  readonly accounts = signal<Membership[]>([]);
  readonly accountId = signal<number | null>(null);
  readonly view = signal<SessionView>(null);

  async switchAccount(id: number): Promise<boolean> {
    const target = this.accounts().find((a) => a.id === id);
    if (!target) return false;
    this.accountId.set(target.id);
    this.view.set(target.role === 'administrator' ? 'admin' : 'agent');
    return true;
  }
}

async function render(accounts: Membership[], currentId: number | null) {
  const session = new FakeSession();
  session.accounts.set(accounts);
  session.accountId.set(currentId);

  await TestBed.configureTestingModule({
    imports: [AccountSwitcher],
    providers: [{ provide: SessionService, useValue: session }],
  }).compileComponents();

  const fixture = TestBed.createComponent(AccountSwitcher);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, session };
}

describe('AccountSwitcher', () => {
  const TWO: Membership[] = [
    { id: 1, name: 'E& Connect', role: 'administrator' },
    { id: 34, name: 'Demo Client', role: 'agent' },
  ];

  it('renders nothing for a user with a single account', async () => {
    const { el } = await render([TWO[0]], 1);
    // It is dropped into menus unconditionally, so "one account" must cost nothing visually —
    // not even the "Accounts" heading or the trailing divider.
    expect(el.textContent?.trim()).toBe('');
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('renders nothing at all before the session has loaded', async () => {
    const { el } = await render([], null);
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('lists every account the user belongs to, with that account’s own role', async () => {
    const { el } = await render(TWO, 1);
    const rows = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.replace(/\s+/g, ' ').trim());

    expect(rows.length).toBe(2);
    expect(rows[0]).toContain('E& Connect');
    expect(rows[0]).toContain('administrator');
    // The role is per-account, not per-user: the same person is only an agent over here.
    expect(rows[1]).toContain('Demo Client');
    expect(rows[1]).toContain('agent');
  });

  it('marks the current account and only the current account', async () => {
    const { el } = await render(TWO, 34);
    const ticks = Array.from(el.querySelectorAll('button')).map((b) => b.querySelector('svg') !== null);
    expect(ticks).toEqual([false, true]);
  });
});
