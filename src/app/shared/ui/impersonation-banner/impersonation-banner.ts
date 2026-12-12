import { Component, inject, signal } from '@angular/core';
import { ApiError } from '../../../core/http/api-error';
import { ImpersonationService } from '../../../core/services/impersonation.service';
import { SessionService } from '../../../core/services/session.service';

/**
 * Shown across the top of every page while this session is viewing Chatwoot as someone else.
 *
 * Without it there is nothing to distinguish an impersonated session from the operator's own —
 * the console would simply look like it belonged to the other user, which is how somebody ends
 * up acting as them by accident, or filing a bug about data they should not be seeing.
 */
@Component({
  selector: 'app-impersonation-banner',
  template: `
    @if (session.impersonating()) {
      <div class="flex items-center gap-3 bg-warn-strong px-4 py-2 text-body text-on-warn">
        <span class="font-semibold">Viewing as {{ session.name() }}</span>
        <span class="text-on-warn/70">
          {{ session.email() }} — using the access of {{ session.impersonatedBy() }}
        </span>

        @if (error(); as message) {
          <span class="font-semibold text-on-warn">{{ message }}</span>
        }

        <button type="button" (click)="stop()" [disabled]="busy()"
                class="ms-auto shrink-0 rounded-lg bg-slab px-3 py-1 text-meta font-medium text-white hover:bg-slab-raised disabled:opacity-50">
          {{ busy() ? 'Returning…' : 'Return to super admin' }}
        </button>
      </div>
    }
  `,
})
export class ImpersonationBanner {
  protected readonly session = inject(SessionService);
  private readonly impersonation = inject(ImpersonationService);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Ends the impersonation and reloads.
   *
   * A full reload for the same reason starting one does it: the gateway has swapped the cookie
   * back, so everything this tab holds in memory — signals, the open websocket, loaded
   * conversations — belongs to the identity being left behind.
   */
  protected stop(): void {
    this.busy.set(true);
    this.error.set(null);

    this.impersonation.stop().subscribe({
      next: () => window.location.assign('/superadmin/users'),
      error: (err) => {
        const failure = ApiError.from(err);
        this.busy.set(false);

        // 410 means the operator's own session expired while they were inside the
        // impersonation. There is nothing to return to, so send them to sign in rather than
        // leaving them pressing a button that cannot work.
        if (failure.status === 410) {
          window.location.assign('/login');
          return;
        }
        this.error.set(failure.detail);
      },
    });
  }
}
