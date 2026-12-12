import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { landingPathFor } from '../../../core/navigation/landing-path';
import { SuperAdminAccountsService } from '../../../core/services/superadmin-accounts.service';
import { SuperAdminUser, SuperAdminUsersService } from '../../../core/services/superadmin-users.service';

/**
 * One user: their details, their memberships, and the option to view Chatwoot as them.
 *
 * Impersonation is kept visually separate and stated plainly, because it is the one action here
 * that uses somebody else's identity rather than changing a record.
 */
@Component({
  selector: 'app-superadmin-user-detail',
  imports: [FormsModule, RouterLink],
  template: `
    <a routerLink="/superadmin/users" class="text-body text-brand-ink hover:underline">&larr; All users</a>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    }

    @if (user(); as u) {
      <div class="mt-2 flex items-center gap-3">
        <h1 class="font-display text-display-lg font-semibold text-ink">{{ u.name }}</h1>
        <span class="text-body text-ink-muted">#{{ u.id }}</span>
        @if (u.superAdmin) {
          <span class="rounded bg-warn-strong px-1.5 py-0.5 text-micro font-bold uppercase text-on-warn">
            super admin
          </span>
        }
        @if (!u.confirmed) {
          <span class="rounded bg-panel px-2 py-0.5 text-meta text-ink-soft">unconfirmed email</span>
        }
      </div>

      @if (!u.manageable) {
        <p class="mt-3 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-body text-warn-ink">
          This user is not registered with the platform app, so Chatwoot will refuse any change to
          them. Running the permissibles backfill script fixes this.
        </p>
      }

      <form (ngSubmit)="save()" class="mt-6 max-w-md space-y-3">
        <h2 class="text-body font-semibold uppercase tracking-wide text-ink-muted">Details</h2>

        <label class="block">
          <span class="text-body text-ink-soft">Name</span>
          <input [(ngModel)]="form.name" name="name" [disabled]="!u.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
        </label>

        <label class="block">
          <span class="text-body text-ink-soft">Display name</span>
          <input [(ngModel)]="form.displayName" name="displayName" [disabled]="!u.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
        </label>

        <label class="block">
          <span class="text-body text-ink-soft">Email</span>
          <input [(ngModel)]="form.email" name="email" type="email" [disabled]="!u.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
          <span class="mt-1 block text-meta text-ink-muted">
            Changed through the Platform API, which skips Chatwoot's reconfirmation step — the new
            address becomes active immediately without the user confirming it.
          </span>
        </label>

        <button type="submit" [disabled]="!u.manageable || busy()"
                class="rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover disabled:opacity-50">
          {{ busy() ? 'Saving…' : 'Save changes' }}
        </button>
        @if (saved()) { <span class="ms-2 text-body text-ok-ink">Saved.</span> }
      </form>

      <section class="mt-8 max-w-xl border-t border-line pt-5">
        <h2 class="text-body font-semibold uppercase tracking-wide text-ink-muted">Account memberships</h2>

        @if (u.memberships.length === 0) {
          <p class="mt-2 text-body text-ink-muted">
            This user belongs to no account, so they cannot sign in to anything yet.
          </p>
        } @else {
          <table class="mt-2 w-full text-body">
            <tbody>
              @for (m of u.memberships; track m.accountId) {
                <tr>
                  <td class="border-b border-line py-2 pe-3">
                    {{ m.accountName }} <span class="text-meta text-ink-muted">#{{ m.accountId }}</span>
                  </td>
                  <td class="border-b border-line py-2 pe-3">
                    <select [ngModel]="m.role" (ngModelChange)="setRole(u, m.accountId, $event)"
                            [name]="'role-' + m.accountId" [disabled]="!u.manageable || busy()"
                            class="rounded-lg border border-line-strong px-2 py-1 text-body disabled:bg-panel">
                      <option value="agent">agent</option>
                      <option value="administrator">administrator</option>
                    </select>
                    @if (m.customRoleId) {
                      <span class="ms-2 rounded bg-panel px-1.5 py-0.5 text-micro text-ink-soft"
                            title="An enterprise custom role is attached, so effective permissions are not the plain role above">
                        custom role #{{ m.customRoleId }}
                      </span>
                    }
                  </td>
                  <td class="border-b border-line py-2 text-right">
                    <button type="button" (click)="removeMembership(u, m.accountId)"
                            [disabled]="!u.manageable || busy()"
                            class="rounded-lg border border-line-strong px-2 py-1 text-meta text-danger-ink disabled:opacity-40">
                      Remove
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }

        <div class="mt-3 flex items-end gap-2">
          <label class="block">
            <span class="text-meta text-ink-muted">Add to account</span>
            <select [(ngModel)]="newMembership.accountId" name="newAccount" [disabled]="!u.manageable"
                    class="mt-1 rounded-lg border border-line-strong px-2 py-1 text-body disabled:bg-panel">
              <option [ngValue]="0">Choose…</option>
              @for (a of addableAccounts(u); track a.id) {
                <option [ngValue]="a.id">{{ a.name }}</option>
              }
            </select>
          </label>
          <label class="block">
            <span class="text-meta text-ink-muted">as</span>
            <select [(ngModel)]="newMembership.role" name="newRole" [disabled]="!u.manageable"
                    class="mt-1 rounded-lg border border-line-strong px-2 py-1 text-body disabled:bg-panel">
              <option value="agent">agent</option>
              <option value="administrator">administrator</option>
            </select>
          </label>
          <button type="button" (click)="addMembership(u)"
                  [disabled]="!u.manageable || busy() || !newMembership.accountId"
                  class="rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:opacity-40">
            Add
          </button>
        </div>
      </section>

      <!-- Impersonation: an identity change, not a record change. Kept apart deliberately. -->
      <section class="mt-8 max-w-xl rounded-lg border border-line-strong bg-panel p-4">
        <h2 class="text-body font-semibold text-ink">View Chatwoot as this user</h2>

        @if (u.superAdmin) {
          <p class="mt-1 text-body text-ink-soft">
            Another super admin cannot be impersonated. Borrowing platform-wide authority is a
            different act from seeing what a user sees, and it would obscure who is really acting.
          </p>
        } @else if (u.memberships.length === 0) {
          <p class="mt-1 text-body text-ink-soft">
            This user belongs to no account, so there is nothing to view as them.
          </p>
        } @else {
          <p class="mt-1 text-body text-ink-soft">
            Opens the console as <strong>{{ u.name }}</strong>, with their accounts and their
            permissions. Your own session is kept, and a banner will offer the way back.
          </p>
          <p class="mt-2 text-meta text-ink-muted">
            Chatwoot's audit trail does not record this as an impersonation — the Platform API
            cannot mint an impersonation-flagged credential, so nothing in Chatwoot will show
            that it was you. This console logs it instead.
          </p>

          @if (confirmingImpersonation()) {
            <div class="mt-3 flex gap-2">
              <button type="button" (click)="impersonate(u)" [disabled]="busy()"
                      class="rounded-lg bg-slab px-3 py-1.5 text-body font-medium text-white hover:bg-slab-raised disabled:opacity-50">
                {{ busy() ? 'Switching…' : 'Yes, view as ' + u.name }}
              </button>
              <button type="button" (click)="confirmingImpersonation.set(false)"
                      class="rounded-lg border border-line-strong bg-panel-raised px-3 py-1.5 text-body">Cancel</button>
            </div>
          } @else {
            <button type="button" (click)="confirmingImpersonation.set(true)"
                    class="mt-3 rounded-lg border border-line-strong bg-panel-raised px-3 py-1.5 text-body">
              View as this user…
            </button>
          }
        }
      </section>

      <section class="mt-8 max-w-xl rounded-lg border border-danger-line bg-danger-soft p-4">
        <h2 class="text-body font-semibold text-danger-ink">Delete this user</h2>
        <p class="mt-1 text-body text-danger-ink">
          Permanently removes the user and detaches them from
          {{ u.memberships.length }} account(s). This cannot be undone.
        </p>

        @if (confirmingDelete()) {
          <label class="mt-3 block">
            <span class="text-body text-danger-ink">Type <strong>{{ u.email }}</strong> to confirm</span>
            <input [(ngModel)]="typedEmail" name="confirmEmail"
                   class="mt-1 w-full rounded-lg border border-danger-line px-3 py-1.5 text-body" />
          </label>
          <div class="mt-3 flex gap-2">
            <button type="button" (click)="remove(u)" [disabled]="typedEmail !== u.email || busy()"
                    class="rounded-lg border border-danger px-3 py-1.5 text-body font-medium text-danger-ink transition hover:bg-danger-soft disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger">
              Delete permanently
            </button>
            <button type="button" (click)="confirmingDelete.set(false)"
                    class="rounded-lg border border-line-strong bg-panel-raised px-3 py-1.5 text-body">Cancel</button>
          </div>
        } @else {
          <button type="button" (click)="confirmingDelete.set(true)" [disabled]="!u.manageable"
                  class="mt-3 rounded-lg border border-danger-line bg-panel-raised px-3 py-1.5 text-body text-danger-ink disabled:opacity-50">
            Delete user…
          </button>
        }
      </section>
    } @else if (!error()) {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminUserDetail implements OnInit {
  private readonly service = inject(SuperAdminUsersService);
  private readonly accountsService = inject(SuperAdminAccountsService);
  private readonly router = inject(Router);

  /** Bound from the ':id' route segment by withComponentInputBinding. */
  readonly id = input.required<string>();

  protected readonly user = signal<SuperAdminUser | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly saved = signal(false);
  protected readonly confirmingDelete = signal(false);
  protected readonly confirmingImpersonation = signal(false);
  protected readonly allAccounts = signal<{ id: number; name: string }[]>([]);

  protected form = { name: '', displayName: '', email: '' };
  protected newMembership = { accountId: 0, role: 'agent' };
  protected typedEmail = '';

  ngOnInit(): void {
    this.load();
    // Needed to offer accounts the user is not yet in. A failure here only costs the dropdown,
    // so it does not surface as a page error.
    this.accountsService.list('', 1).subscribe({
      next: (page) => this.allAccounts.set(page.accounts.map((a) => ({ id: a.id, name: a.name }))),
      error: () => this.allAccounts.set([]),
    });
  }

  protected addableAccounts(u: SuperAdminUser): { id: number; name: string }[] {
    const joined = new Set(u.memberships.map((m) => m.accountId));
    return this.allAccounts().filter((a) => !joined.has(a.id));
  }

  protected save(): void {
    const current = this.user();
    if (!current) return;

    const changes: Record<string, string> = {};
    if (this.form.name !== current.name) changes['name'] = this.form.name;
    if (this.form.displayName !== (current.displayName ?? '')) changes['displayName'] = this.form.displayName;
    if (this.form.email !== current.email) changes['email'] = this.form.email;

    if (Object.keys(changes).length === 0) {
      this.saved.set(true);
      return;
    }

    this.run(this.service.update(Number(this.id()), changes));
  }

  protected setRole(u: SuperAdminUser, accountId: number, role: string): void {
    this.run(this.service.setMembership(u.id, accountId, role));
  }

  protected addMembership(u: SuperAdminUser): void {
    if (!this.newMembership.accountId) return;
    this.run(this.service.setMembership(u.id, this.newMembership.accountId, this.newMembership.role));
    this.newMembership = { accountId: 0, role: 'agent' };
  }

  protected removeMembership(u: SuperAdminUser, accountId: number): void {
    this.run(this.service.removeMembership(u.id, accountId));
  }

  /**
   * Starts the impersonation, then reloads the page at the agent inbox.
   *
   * A full reload rather than a router navigation, because the gateway has swapped the session
   * cookie: every cached signal, open websocket and loaded conversation in this tab belongs to
   * the previous identity, and carrying any of it across would show one user's data under
   * another user's name.
   */
  protected impersonate(u: SuperAdminUser): void {
    this.busy.set(true);
    this.error.set(null);

    this.service.impersonate(u.id).subscribe({
      next: (started) => {
        window.location.assign(landingPathFor(started.role === 'administrator' ? 'admin' : 'agent'));
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }

  protected remove(u: SuperAdminUser): void {
    if (this.typedEmail !== u.email) return;

    this.busy.set(true);
    this.service.remove(u.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.router.navigateByUrl('/superadmin/users');
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }

  /** Runs a write, then re-reads so memberships and details reflect what Chatwoot now holds. */
  private run(request: { subscribe: (observer: Record<string, (v: unknown) => void>) => void }): void {
    this.busy.set(true);
    this.saved.set(false);
    this.error.set(null);

    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.saved.set(true);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(ApiError.from(err).detail);
        // Re-read anyway: a refused write leaves the form showing values Chatwoot rejected.
        this.load();
      },
    });
  }

  private load(): void {
    this.service.get(Number(this.id())).subscribe({
      next: (u) => {
        this.user.set(u);
        this.form = { name: u.name, displayName: u.displayName ?? '', email: u.email };
      },
      error: (err) => this.error.set(ApiError.from(err).detail),
    });
  }
}
