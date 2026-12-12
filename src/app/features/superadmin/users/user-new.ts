import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { SuperAdminUsersService } from '../../../core/services/superadmin-users.service';

/**
 * Creates a user.
 *
 * Chatwoot skips confirmation for users made this way (`skip_confirmation!`), so the address is
 * active immediately and no email is sent — which also means nothing tells the person their
 * password. That is stated on the form rather than left for the operator to discover.
 */
@Component({
  selector: 'app-superadmin-user-new',
  imports: [FormsModule, RouterLink],
  template: `
    <a routerLink="/superadmin/users" class="text-body text-brand-ink hover:underline">&larr; All users</a>
    <h1 class="mt-2 font-display text-display-lg font-semibold text-ink">New user</h1>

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
        <span class="text-body text-ink-soft">Email <span class="text-danger-ink">*</span></span>
        <input [(ngModel)]="form.email" name="email" type="email" required
               class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body" />
        <span class="mt-1 block text-meta text-ink-muted">
          If this address already belongs to someone, Chatwoot returns that existing user rather
          than creating a new one. You will be told which happened.
        </span>
      </label>

      <label class="block">
        <span class="text-body text-ink-soft">Temporary password <span class="text-danger-ink">*</span></span>
        <input [(ngModel)]="form.password" name="password" type="password" required minlength="6"
               autocomplete="new-password"
               class="mt-1 w-full rounded-lg border border-line-strong px-3 py-1.5 text-body" />
        <span class="mt-1 block text-meta text-ink-muted">
          No email is sent — users created here skip confirmation. You will need to pass this on
          yourself, and they should change it.
        </span>
      </label>

      <button type="submit" [disabled]="!valid() || saving()"
              class="rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover disabled:opacity-50">
        {{ saving() ? 'Creating…' : 'Create user' }}
      </button>
    </form>

    <p class="mt-4 max-w-md text-meta text-ink-muted">
      The user is created with no account memberships and cannot sign in until you add one on
      their page.
    </p>
  `,
})
export class SuperAdminUserNew {
  private readonly service = inject(SuperAdminUsersService);
  private readonly router = inject(Router);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected form = { name: '', email: '', password: '' };

  protected valid(): boolean {
    return (
      this.form.name.trim().length > 0 &&
      this.form.email.trim().length > 0 &&
      this.form.password.length >= 6
    );
  }

  protected create(): void {
    if (!this.valid() || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);

    this.service
      .create({
        name: this.form.name.trim(),
        email: this.form.email.trim(),
        password: this.form.password,
      })
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          // The password is deliberately not kept anywhere after this point.
          this.form.password = '';
          this.router.navigateByUrl(`/superadmin/users/${created.id}`);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(ApiError.from(err).detail);
        },
      });
  }
}
