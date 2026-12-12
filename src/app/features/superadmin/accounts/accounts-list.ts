import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { AccountPage, SuperAdminAccountsService } from '../../../core/services/superadmin-accounts.service';

/**
 * Every account on the instance.
 *
 * The list comes from the database rather than the Platform API, which would return only the
 * accounts registered with the platform app — a list that silently omits tenants. Those that are
 * present but unregistered are shown with a "read-only" marker instead, so the operator learns
 * the account cannot be edited before trying rather than after.
 */
@Component({
  selector: 'app-superadmin-accounts',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="flex items-center gap-3">
      <h1 class="font-display text-display-lg font-semibold text-ink">Accounts</h1>
      @if (page(); as p) {
        <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ p.total }}</span>
      }
      <a routerLink="/superadmin/accounts/new"
         class="ms-auto rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover">
        New account
      </a>
    </div>

    <input type="search" [ngModel]="query()" (ngModelChange)="search($event)" placeholder="Search by name…"
           class="mt-4 w-full max-w-sm rounded-lg border border-line-strong px-3 py-1.5 text-body" />

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (page(); as p) {
      <table class="mt-4 w-full border-separate border-spacing-0 text-body">
        <thead class="text-left text-meta uppercase tracking-wide text-ink-muted">
          <tr>
            <th class="border-b border-line py-2 pe-3 font-medium">Account</th>
            <th class="border-b border-line py-2 pe-3 font-medium">Status</th>
            <th class="border-b border-line py-2 pe-3 text-right font-medium">Users</th>
            <th class="border-b border-line py-2 pe-3 text-right font-medium">Inboxes</th>
            <th class="border-b border-line py-2 text-right font-medium">Conversations</th>
          </tr>
        </thead>
        <tbody>
          @for (a of p.accounts; track a.id) {
            <tr class="hover:bg-panel">
              <td class="border-b border-line py-2 pe-3">
                <a [routerLink]="['/superadmin/accounts', a.id]" class="font-medium text-brand-ink hover:underline">
                  {{ a.name }}
                </a>
                <span class="ms-1.5 text-meta text-ink-muted">#{{ a.id }}</span>
                @if (!a.manageable) {
                  <span class="ms-2 rounded bg-warn-muted px-1.5 py-0.5 text-micro text-warn-ink"
                        title="Not registered with the platform app, so Chatwoot will refuse any change to it">
                    read-only
                  </span>
                }
              </td>
              <td class="border-b border-line py-2 pe-3">
                <span [class]="statusBadge(a.status)">{{ a.status }}</span>
              </td>
              <td class="border-b border-line py-2 pe-3 text-right tabular-nums">{{ a.userCount }}</td>
              <td class="border-b border-line py-2 pe-3 text-right tabular-nums">{{ a.inboxCount }}</td>
              <td class="border-b border-line py-2 text-right tabular-nums">{{ a.conversationCount }}</td>
            </tr>
          } @empty {
            <tr><td colspan="5" class="py-6 text-center text-ink-muted">No accounts match that search.</td></tr>
          }
        </tbody>
      </table>

      @if (p.total > p.pageSize) {
        <div class="mt-4 flex items-center gap-3 text-body">
          <button type="button" (click)="go(p.page - 1)" [disabled]="p.page <= 1"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Previous</button>
          <span class="text-ink-muted">Page {{ p.page }} of {{ lastPage(p) }}</span>
          <button type="button" (click)="go(p.page + 1)" [disabled]="p.page >= lastPage(p)"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Next</button>
        </div>
      }
    } @else {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminAccounts {
  private readonly service = inject(SuperAdminAccountsService);

  protected readonly page = signal<AccountPage | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');

  /** Guards against an earlier, slower response overwriting a later one. */
  private latestRequest = 0;

  constructor() {
    this.load(1);
  }

  protected search(value: string): void {
    this.query.set(value);
    this.load(1);
  }

  protected go(page: number): void {
    this.load(page);
  }

  protected lastPage(p: AccountPage): number {
    return Math.max(1, Math.ceil(p.total / p.pageSize));
  }

  protected statusBadge(status: string): string {
    const base = 'rounded-full px-2 py-0.5 text-meta font-medium ';
    if (status === 'active') return base + 'bg-ok-muted text-ok-ink';
    if (status === 'suspended') return base + 'bg-danger-muted text-danger-ink';
    // An unrecognised status is not assumed healthy — Chatwoot could add a third state.
    return base + 'bg-panel text-ink-soft';
  }

  private load(page: number): void {
    const request = ++this.latestRequest;
    this.error.set(null);

    this.service.list(this.query(), page).subscribe({
      next: (p) => {
        if (request === this.latestRequest) this.page.set(p);
      },
      error: (err) => {
        if (request === this.latestRequest) this.error.set(ApiError.from(err).detail);
      },
    });
  }
}
