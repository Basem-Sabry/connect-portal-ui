import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { SuperAdminAccount, SuperAdminAccountsService } from '../../../core/services/superadmin-accounts.service';

/** Offered on edit. Chatwoot stores locale as an enum, so only its own codes are valid. */
const LOCALES = ['en', 'ar', 'fr', 'de', 'es', 'pt_BR', 'it', 'nl', 'tr', 'ru'];

/**
 * One account: what it holds, and the three things an operator can do to it.
 *
 * Suspending is offered before deleting, and deleting demands the account name typed out. The
 * two look adjacent in a UI but are not comparable: suspension is reversible, deletion takes the
 * conversations, contacts and inboxes with it and cannot be undone.
 */
@Component({
  selector: 'app-superadmin-account-detail',
  imports: [FormsModule, RouterLink],
  template: `
    <a routerLink="/superadmin/accounts" class="text-body text-brand-ink hover:underline">&larr; All accounts</a>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    }

    @if (account(); as a) {
      <div class="mt-2 flex items-center gap-3">
        <h1 class="font-display text-display-lg font-semibold text-ink">{{ a.name }}</h1>
        <span class="text-body text-ink-muted">#{{ a.id }}</span>
        <span [class]="a.status === 'suspended'
                ? 'rounded-full bg-danger-muted px-2 py-0.5 text-meta font-medium text-danger-ink'
                : 'rounded-full bg-ok-muted px-2 py-0.5 text-meta font-medium text-ok-ink'">
          {{ a.status }}
        </span>
      </div>

      @if (!a.manageable) {
        <p class="mt-3 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-body text-warn-ink">
          This account is not registered with the platform app, so Chatwoot will refuse any change to it.
          It can be viewed but not edited. Running the permissibles backfill script fixes this.
        </p>
      } @else if (a.enrichmentFailed) {
        <p class="mt-3 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-body text-warn-ink">
          Chatwoot's Platform API could not be reached, so locale and feature flags are not shown.
          The figures below come from the database and are accurate.
        </p>
      }

      <dl class="mt-5 grid grid-cols-3 gap-4 text-body">
        <div><dt class="text-ink-muted">Users</dt><dd class="text-display tabular-nums text-ink">{{ a.userCount }}</dd></div>
        <div><dt class="text-ink-muted">Inboxes</dt><dd class="text-display tabular-nums text-ink">{{ a.inboxCount }}</dd></div>
        <div><dt class="text-ink-muted">Conversations</dt>
          <dd class="text-display tabular-nums text-ink">{{ a.conversationCount }}</dd></div>
      </dl>

      <form (ngSubmit)="save()" class="mt-6 max-w-md space-y-3">
        <h2 class="text-body font-semibold uppercase tracking-wide text-ink-muted">Settings</h2>

        <label class="block">
          <span class="text-body text-ink-soft">Name</span>
          <input [(ngModel)]="form.name" name="name" [disabled]="!a.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
        </label>

        <label class="block">
          <span class="text-body text-ink-soft">Locale</span>
          <select [(ngModel)]="form.locale" name="locale" [disabled]="!a.manageable"
                  class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel">
            @for (code of locales; track code) { <option [value]="code">{{ code }}</option> }
          </select>
        </label>

        <label class="block">
          <span class="text-body text-ink-soft">Reply-to domain</span>
          <input [(ngModel)]="form.domain" name="domain" [disabled]="!a.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
        </label>

        <label class="block">
          <span class="text-body text-ink-soft">Support email</span>
          <input [(ngModel)]="form.supportEmail" name="supportEmail" [disabled]="!a.manageable"
                 class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:bg-panel" />
        </label>

        <button type="submit" [disabled]="!a.manageable || saving()"
                class="rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover disabled:opacity-50">
          {{ saving() ? 'Saving…' : 'Save changes' }}
        </button>
        @if (saved()) { <span class="ms-2 text-body text-ok-ink">Saved.</span> }
      </form>

      <!-- Suspension first: it is the reversible way to cut a tenant off. -->
      <section class="mt-8 max-w-md border-t border-line pt-5">
        <h2 class="text-body font-semibold uppercase tracking-wide text-ink-muted">Access</h2>
        @if (a.status === 'suspended') {
          <p class="mt-2 text-body text-ink-soft">Suspended. Its users cannot sign in.</p>
          <button type="button" (click)="setStatus('active')" [disabled]="!a.manageable || saving()"
                  class="mt-2 rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:opacity-50">
            Reactivate account
          </button>
        } @else {
          <p class="mt-2 text-body text-ink-soft">
            Suspending blocks sign-in for every user of this account. Nothing is deleted and it can be undone.
          </p>
          <button type="button" (click)="setStatus('suspended')" [disabled]="!a.manageable || saving()"
                  class="mt-2 rounded-lg border border-warn-line px-3 py-1.5 text-body text-warn-ink disabled:opacity-50">
            Suspend account
          </button>
        }
        <p class="mt-2 text-meta text-ink-muted">
          Chatwoot's own super admin also records a suspension reason. The Platform API cannot write that
          field, so a suspension made here leaves its suspension history empty.
        </p>
      </section>

      <section class="mt-8 max-w-md rounded-lg border border-danger-line bg-danger-soft p-4">
        <h2 class="text-body font-semibold text-danger-ink">Delete this account</h2>
        <p class="mt-1 text-body text-danger-ink">
          Permanently removes the account and everything in it — {{ a.conversationCount }} conversations,
          {{ a.inboxCount }} inboxes and {{ a.userCount }} memberships. This cannot be undone.
        </p>

        @if (confirming()) {
          <label class="mt-3 block">
            <span class="text-body text-danger-ink">Type <strong>{{ a.name }}</strong> to confirm</span>
            <input [(ngModel)]="typedName" name="confirmName"
                   class="mt-1 w-full rounded-lg border border-danger-line px-3 py-1.5 text-body" />
          </label>
          <div class="mt-3 flex gap-2">
            <button type="button" (click)="remove(a)" [disabled]="typedName !== a.name || saving()"
                    class="rounded-lg border border-danger px-3 py-1.5 text-body font-medium text-danger-ink transition hover:bg-danger-soft disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger">
              Delete permanently
            </button>
            <button type="button" (click)="confirming.set(false)"
                    class="rounded-lg border border-line-strong bg-panel-raised px-3 py-1.5 text-body">Cancel</button>
          </div>
        } @else {
          <button type="button" (click)="confirming.set(true)" [disabled]="!a.manageable"
                  class="mt-3 rounded-lg border border-danger-line bg-panel-raised px-3 py-1.5 text-body text-danger-ink disabled:opacity-50">
            Delete account…
          </button>
        }
      </section>
    } @else if (!error()) {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminAccountDetail implements OnInit {
  private readonly service = inject(SuperAdminAccountsService);
  private readonly router = inject(Router);

  protected readonly locales = LOCALES;
  protected readonly account = signal<SuperAdminAccount | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly confirming = signal(false);

  protected form = { name: '', locale: 'en', domain: '', supportEmail: '' };
  protected typedName = '';

  /**
   * Bound from the ':id' route segment by withComponentInputBinding, which app.config.ts
   * enables. Read here rather than from location.pathname: the router is the component's real
   * input, and a signal input can be set directly in a test.
   */
  readonly id = input.required<string>();

  ngOnInit(): void {
    this.load();
  }

  protected save(): void {
    const current = this.account();
    if (!current) return;

    // Only changed fields are sent: Chatwoot applies a PATCH literally, so including an
    // untouched field would rewrite it with whatever the form happened to hold.
    const changes: Record<string, string> = {};
    if (this.form.name !== current.name) changes['name'] = this.form.name;
    if (this.form.locale !== (current.locale ?? '')) changes['locale'] = this.form.locale;
    if (this.form.domain !== (current.domain ?? '')) changes['domain'] = this.form.domain;
    if (this.form.supportEmail !== (current.supportEmail ?? '')) changes['supportEmail'] = this.form.supportEmail;

    if (Object.keys(changes).length === 0) {
      this.saved.set(true);
      return;
    }
    this.send(changes);
  }

  protected setStatus(status: 'active' | 'suspended'): void {
    this.send({ status });
  }

  protected remove(account: SuperAdminAccount): void {
    if (this.typedName !== account.name) return;

    this.saving.set(true);
    this.service.remove(account.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.router.navigateByUrl('/superadmin/accounts');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }

  private send(changes: Record<string, string>): void {
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);

    this.service.update(Number(this.id()), changes).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.set(true);
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }

  private load(): void {
    this.service.get(Number(this.id())).subscribe({
      next: (a) => {
        this.account.set(a);
        this.form = {
          name: a.name,
          locale: a.locale ?? 'en',
          domain: a.domain ?? '',
          supportEmail: a.supportEmail ?? '',
        };
      },
      error: (err) => this.error.set(ApiError.from(err).detail),
    });
  }
}
