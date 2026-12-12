import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { SuperAdminUsersService, UserPage } from '../../../core/services/superadmin-users.service';

/**
 * Every user on the instance.
 *
 * Read from the database, because the Platform API has no users index at all — there is no
 * endpoint that answers "who is on this instance?", only one that fetches an id you already
 * know.
 */
@Component({
  selector: 'app-superadmin-users',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="flex items-center gap-3">
      <h1 class="text-xl font-semibold text-ink">Users</h1>
      @if (page(); as p) {
        <span class="rounded-full bg-panel px-2 py-0.5 text-xs text-ink-soft">{{ p.total }}</span>
      }
      <a routerLink="/superadmin/users/new"
         class="ml-auto rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">
        New user
      </a>
    </div>

    <input type="search" [ngModel]="query()" (ngModelChange)="search($event)"
           placeholder="Search by name or email…"
           class="mt-4 w-full max-w-sm rounded-lg border border-line-strong px-3 py-1.5 text-sm" />

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger-ink">{{ message }}</p>
    } @else if (page(); as p) {
      <table class="mt-4 w-full border-separate border-spacing-0 text-sm">
        <thead class="text-left text-xs uppercase tracking-wide text-ink-muted">
          <tr>
            <th class="border-b border-line py-2 pr-3 font-medium">User</th>
            <th class="border-b border-line py-2 pr-3 font-medium">Email</th>
            <th class="border-b border-line py-2 font-medium">Accounts</th>
          </tr>
        </thead>
        <tbody>
          @for (u of p.users; track u.id) {
            <tr class="hover:bg-panel">
              <td class="border-b border-line py-2 pr-3">
                <a [routerLink]="['/superadmin/users', u.id]" class="font-medium text-brand-ink hover:underline">
                  {{ u.name }}
                </a>
                <span class="ml-1.5 text-xs text-ink-muted">#{{ u.id }}</span>
                @if (u.superAdmin) {
                  <span class="ml-2 rounded bg-warn-strong px-1.5 py-0.5 text-[11px] font-bold uppercase text-on-warn">
                    super admin
                  </span>
                }
                @if (!u.manageable) {
                  <span class="ml-2 rounded bg-warn-muted px-1.5 py-0.5 text-[11px] text-warn-ink"
                        title="Not registered with the platform app, so Chatwoot will refuse any change">
                    read-only
                  </span>
                }
              </td>
              <td class="border-b border-line py-2 pr-3">
                {{ u.email }}
                @if (!u.confirmed) {
                  <span class="ml-1.5 rounded bg-panel px-1.5 py-0.5 text-[11px] text-ink-soft"
                        title="This user has not confirmed their email address">
                    unconfirmed
                  </span>
                }
              </td>
              <td class="border-b border-line py-2">
                @if (u.memberships.length === 0) {
                  <span class="text-ink-muted">none</span>
                } @else {
                  <span class="text-ink-soft">{{ summarise(u.memberships) }}</span>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="3" class="py-6 text-center text-ink-muted">No users match that search.</td></tr>
          }
        </tbody>
      </table>

      @if (p.total > p.pageSize) {
        <div class="mt-4 flex items-center gap-3 text-sm">
          <button type="button" (click)="go(p.page - 1)" [disabled]="p.page <= 1"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Previous</button>
          <span class="text-ink-muted">Page {{ p.page }} of {{ lastPage(p) }}</span>
          <button type="button" (click)="go(p.page + 1)" [disabled]="p.page >= lastPage(p)"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Next</button>
        </div>
      }
    } @else {
      <p class="mt-4 text-sm text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminUsers {
  private readonly service = inject(SuperAdminUsersService);

  protected readonly page = signal<UserPage | null>(null);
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

  protected lastPage(p: UserPage): number {
    return Math.max(1, Math.ceil(p.total / p.pageSize));
  }

  protected summarise(memberships: { accountName: string; role: string }[]): string {
    return memberships.map((m) => `${m.accountName} (${m.role})`).join(', ');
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
