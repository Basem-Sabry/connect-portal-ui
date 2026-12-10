import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { environment } from '@env/environment';
import { ApiError } from '../../../core/http/api-error';

/** What GET /api/superadmin/status returns. Booleans and a probe result — never a credential. */
interface StatusPayload {
  userId: number;
  email: string;
  platformApiConfigured: boolean;
  readOnlyDbConfigured: boolean;
  /** null when no datasource is configured at all, rather than false. */
  readOnlyDbReachable: boolean | null;
}

/**
 * Phase 0's only page: whether the two dependencies the later phases need are actually wired.
 *
 * It exists because both can be absent without the gateway complaining — that is deliberate, as
 * super admin is an optional surface and the gateway must boot without it. The cost of that
 * choice is that a missing platform token would otherwise first surface as an inexplicable
 * failure somewhere in Phase 1, so it is made visible here instead.
 */
@Component({
  selector: 'app-superadmin-status',
  template: `
    <h1 class="text-xl font-semibold text-ink-900">Status</h1>
    <p class="mt-1 max-w-prose text-sm text-ink-500">
      The super admin surface needs two things the rest of the console does not. Both are optional
      to the gateway, which boots happily without them, so this page is where their absence shows.
    </p>

    @if (error(); as message) {
      <p class="mt-6 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ message }}
      </p>
    } @else if (status(); as s) {
      <dl class="mt-6 max-w-xl divide-y divide-ink-100 rounded-xl border border-ink-100">
        <div class="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <dt class="text-sm font-medium text-ink-900">Platform API</dt>
            <dd class="text-xs text-ink-500">Used for every super admin write, so Chatwoot's jobs still run.</dd>
          </div>
          <span [class]="badge(s.platformApiConfigured)">
            {{ s.platformApiConfigured ? 'Configured' : 'Not configured' }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <dt class="text-sm font-medium text-ink-900">Read-only database</dt>
            <dd class="text-xs text-ink-500">Lists and counts the Platform API cannot serve.</dd>
          </div>
          <span [class]="badge(s.readOnlyDbConfigured)">
            {{ s.readOnlyDbConfigured ? 'Configured' : 'Not configured' }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <dt class="text-sm font-medium text-ink-900">Database reachable</dt>
            <dd class="text-xs text-ink-500">A single SELECT, run just now.</dd>
          </div>
          <span [class]="badge(s.readOnlyDbReachable)">
            {{ s.readOnlyDbReachable === null ? 'Not applicable' : s.readOnlyDbReachable ? 'Reachable' : 'Unreachable' }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <dt class="text-sm font-medium text-ink-900">Signed in as</dt>
            <dd class="text-xs text-ink-500">As the gateway resolved this session, not as the browser claims.</dd>
          </div>
          <span class="text-sm text-ink-700">{{ s.email }} (#{{ s.userId }})</span>
        </div>
      </dl>
    } @else {
      <p class="mt-6 text-sm text-ink-400">Checking…</p>
    }
  `,
})
export class SuperAdminStatus {
  private readonly http = inject(HttpClient);

  protected readonly status = signal<StatusPayload | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.http.get<StatusPayload>(`${environment.api}/superadmin/status`).subscribe({
      next: (s) => this.status.set(s),
      error: (err) => this.error.set(`Could not read super admin status: ${ApiError.from(err).detail}`),
    });
  }

  /** null means "not applicable" rather than failing, so it reads neutral rather than red. */
  protected badge(ok: boolean | null): string {
    const base = 'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ';
    if (ok === null) return base + 'bg-ink-100 text-ink-500';
    return base + (ok ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800');
  }
}
