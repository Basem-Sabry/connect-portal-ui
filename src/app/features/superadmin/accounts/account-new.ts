import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { SuperAdminAccountsService } from '../../../core/services/superadmin-accounts.service';

/**
 * Creates an account through Chatwoot's Platform API.
 *
 * Only the name is required. Creating through the API also registers the new account with the
 * platform app, so unlike the accounts that pre-date this console it is immediately editable
 * here — no backfill needed.
 */
@Component({
  selector: 'app-superadmin-account-new',
  imports: [FormsModule, RouterLink],
  template: `
    <a routerLink="/superadmin/accounts" class="text-body text-brand-ink hover:underline">&larr; All accounts</a>
    <h1 class="mt-2 font-display text-display-lg font-semibold text-ink">New account</h1>

    @if (error(); as message) {
      <p class="mt-4 max-w-md rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">
        {{ message }}
      </p>
    }

    <form (ngSubmit)="create()" class="mt-5 max-w-md space-y-3">
      <label class="block">
        <span class="text-body text-ink-soft">Name <span class="text-danger-ink">*</span></span>
        <input [(ngModel)]="form.name" name="name" required autofocus
               class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body" />
      </label>

      <label class="block">
        <span class="text-body text-ink-soft">Locale</span>
        <select [(ngModel)]="form.locale" name="locale"
                class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body">
          @for (code of locales; track code) { <option [value]="code">{{ code }}</option> }
        </select>
      </label>

      <label class="block">
        <span class="text-body text-ink-soft">Support email <span class="text-ink-muted">(optional)</span></span>
        <input [(ngModel)]="form.supportEmail" name="supportEmail" type="email"
               class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body" />
      </label>

      <button type="submit" [disabled]="!form.name.trim() || saving()"
              class="rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover disabled:opacity-50">
        {{ saving() ? 'Creating…' : 'Create account' }}
      </button>
    </form>

    <p class="mt-4 max-w-md text-meta text-ink-muted">
      The account is created with no users. Add its first administrator from the Users section.
    </p>
  `,
})
export class SuperAdminAccountNew {
  private readonly service = inject(SuperAdminAccountsService);
  private readonly router = inject(Router);

  protected readonly locales = ['en', 'ar', 'fr', 'de', 'es', 'pt_BR', 'it', 'nl', 'tr', 'ru'];
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected form = { name: '', locale: 'en', supportEmail: '' };

  protected create(): void {
    const name = this.form.name.trim();
    if (!name || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);

    this.service
      .create({
        name,
        locale: this.form.locale,
        // Blank rather than null: the gateway drops empty values, so an untouched optional
        // field is simply not sent.
        supportEmail: this.form.supportEmail.trim(),
      })
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.router.navigateByUrl(`/superadmin/accounts/${created.id}`);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(ApiError.from(err).detail);
        },
      });
  }
}
