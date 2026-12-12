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
      <!--
        Filled with 'ink', the text colour, so the band is the inverse of the page: a dark band
        on a light theme, a bright one on a dark theme, carrying no hue at all. It is a state,
        not an alarm, and red is spoken for.

        Every dark surface in the system fails here. 'slab' measures 16.38 against the light
        canvas and 1.04 against the dark one, so a slab band is unmistakable in one theme and
        invisible in the other; 'slab-raised' manages 1.20. 'ink' is the only token that
        separates from the canvas in both — 16.38 and 16.99 — because being far from the page is
        the whole job of a text colour.
      -->
      <div class="flex items-center gap-3 bg-ink px-4 py-2 text-body text-canvas">
        <span class="h-2 w-2 shrink-0 rounded-full bg-canvas"></span>
        <span class="font-semibold">Viewing as {{ session.name() }}</span>
        <span class="text-canvas/75">
          {{ session.email() }} — using the access of {{ session.impersonatedBy() }}
        </span>

        @if (error(); as message) {
          <span class="font-semibold text-canvas">{{ message }}</span>
        }

        <button type="button" (click)="stop()" [disabled]="busy()"
                class="ms-auto shrink-0 rounded-lg px-3 py-1 text-meta font-medium text-canvas ring-1 ring-canvas/40 transition hover:bg-canvas/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas disabled:opacity-50">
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
