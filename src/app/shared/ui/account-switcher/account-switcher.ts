import { Component, computed, inject, signal } from '@angular/core';
import { SessionService } from '../../../core/services/session.service';
import { landingPathFor } from '../../../core/navigation/landing-path';

/**
 * Lets a user move between the accounts they belong to.
 *
 * Renders nothing for a user with a single account — the common case — so it can be dropped
 * into any menu unconditionally without the host checking first.
 *
 * **Membership is enforced by the gateway, not here.** This list decides what to OFFER; the
 * gateway refuses a switch to an account the user is not a member of. Never read the absence of
 * an entry here as the security boundary.
 */
@Component({
  selector: 'ui-account-switcher',
  template: `
    @if (show()) {
      <p class="px-2 pb-1 pt-0.5 text-micro font-semibold uppercase tracking-wide text-ink-muted">Accounts</p>
      @for (acct of accounts(); track acct.id) {
        <button type="button" (click)="switchAccount(acct.id)" [disabled]="switchingTo() !== null"
                class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-body hover:bg-panel disabled:cursor-wait disabled:opacity-60">
          <span class="flex h-4 w-4 shrink-0 items-center justify-center">
            @if (acct.id === currentAccountId()) {
              <svg class="h-4 w-4 text-brand-ink" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M16.7 5.3a1 1 0 010 1.42l-7.5 7.5a1 1 0 01-1.42 0L3.3 9.7a1 1 0 011.42-1.42l3.07 3.08 6.79-6.79a1 1 0 011.42 0z" clip-rule="evenodd" />
              </svg>
            } @else if (switchingTo() === acct.id) {
              <span class="h-3 w-3 animate-spin rounded-full border-2 border-line-strong border-t-brand-600"></span>
            }
          </span>
          <span class="min-w-0 flex-1 truncate" [class.font-semibold]="acct.id === currentAccountId()">{{ acct.name }}</span>
          <span class="shrink-0 text-meta capitalize text-ink-muted">{{ acct.role }}</span>
        </button>
      }
      <div class="my-1 h-px bg-panel"></div>
    }
  `,
})
export class AccountSwitcher {
  private readonly session = inject(SessionService);

  protected readonly accounts = computed(() => this.session.accounts());
  protected readonly currentAccountId = computed(() => this.session.accountId());
  protected readonly switchingTo = signal<number | null>(null);

  /** One account is not a choice, so show nothing rather than a list of one. */
  protected readonly show = computed(() => this.accounts().length > 1);

  /**
   * Switches account, then reloads the app from the root.
   *
   * The reload is deliberate, not laziness. Two things have to happen that an in-place update
   * would not reliably do: every service holding account-scoped data must drop it, and the
   * websocket must reopen so the gateway writes the new account id into the subscribe frame —
   * a socket opened before the switch keeps streaming the PREVIOUS account's events. A reload
   * does both, and cannot be defeated by a service added later and left out of a manual
   * invalidation list. Showing one tenant's data under another's name is the failure this
   * avoids, which is worth more than a slicker transition.
   *
   * It leaves the current URL behind rather than reloading in place, because that URL — an open
   * conversation, say — names a record belonging to the account being left. The destination is
   * chosen the way the login screen chooses it, from the role of the account just switched TO:
   * an agent sent to `/settings` would be bounced straight back out by `adminGuard`. It is
   * deliberately NOT `/`, which the router redirects to `/login` whether or not a session exists.
   */
  protected async switchAccount(accountId: number): Promise<void> {
    if (accountId === this.currentAccountId() || this.switchingTo() !== null) return;
    this.switchingTo.set(accountId);

    if (!(await this.session.switchAccount(accountId))) {
      this.switchingTo.set(null);
      return;
    }
    window.location.assign(landingPathFor(this.session.view()));
  }
}
