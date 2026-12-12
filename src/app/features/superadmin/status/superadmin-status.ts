import { Component, inject, signal } from '@angular/core';
import { ApiError } from '../../../core/http/api-error';
import { InstanceStatus, SuperAdminDashboardService } from '../../../core/services/superadmin-dashboard.service';

/**
 * What this instance is and whether its parts are up.
 *
 * Mirrors Chatwoot's own instance status page as far as this architecture reaches, and then says
 * plainly where it stops. The "not shown here" section is deliberate: an operator comparing the
 * two pages would otherwise be left wondering whether a missing metric means something is broken.
 */
@Component({
  selector: 'app-superadmin-status',
  template: `
    <h1 class="font-display text-display-lg font-semibold text-ink">Instance status</h1>
    <p class="mt-1 max-w-prose text-body text-ink-muted">
      Three independent sources: Chatwoot's own health endpoint, this gateway's read-only database
      connection, and the gateway's configuration. They fail separately, so each is reported
      separately.
    </p>

    @if (error(); as message) {
      <p class="mt-6 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (status(); as s) {
      <section class="mt-6 max-w-2xl">
        <h2 class="text-meta font-semibold uppercase tracking-wide text-ink-muted">Chatwoot</h2>
        <dl class="mt-2 divide-y divide-line rounded-xl border border-line">
          <div class="flex items-center justify-between gap-4 px-4 py-3">
            <dt class="text-body text-ink">Reachable</dt>
            <dd><span [class]="badge(s.chatwoot.reachable)">{{ s.chatwoot.reachable ? 'Yes' : 'No' }}</span></dd>
          </div>
          @if (s.chatwoot.reachable) {
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <dt class="text-body text-ink">Version</dt>
              <dd class="text-body tabular-nums text-ink-soft">{{ s.chatwoot.version }}</dd>
            </div>
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <dt class="text-body text-ink">Queue services</dt>
                <dd class="text-meta text-ink-muted">Chatwoot's own Redis ping — its answer, not ours.</dd>
              </div>
              <dd><span [class]="badge(s.chatwoot.queueServices === 'ok')">{{ s.chatwoot.queueServices }}</span></dd>
            </div>
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <dt class="text-body text-ink">Data services</dt>
              <dd><span [class]="badge(s.chatwoot.dataServices === 'ok')">{{ s.chatwoot.dataServices }}</span></dd>
            </div>
          } @else {
            <div class="px-4 py-3">
              <dd class="text-body text-danger-ink">{{ s.chatwoot.error }}</dd>
            </div>
          }
        </dl>
      </section>

      <section class="mt-6 max-w-2xl">
        <h2 class="text-meta font-semibold uppercase tracking-wide text-ink-muted">Read-only database</h2>
        <dl class="mt-2 divide-y divide-line rounded-xl border border-line">
          <div class="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <dt class="text-body text-ink">Connection</dt>
              <dd class="text-meta text-ink-muted">Serves every list and count the Platform API cannot.</dd>
            </div>
            <dd>
              <span [class]="badge(s.database.reachable)">
                {{ s.database.configured ? (s.database.reachable ? 'Reachable' : 'Unreachable') : 'Not configured' }}
              </span>
            </dd>
          </div>
          @if (s.database.serverVersion) {
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <dt class="text-body text-ink">Postgres version</dt>
              <dd class="text-body text-ink-soft">{{ s.database.serverVersion }}</dd>
            </div>
          }
          @if (s.database.latestAppliedMigration) {
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <dt class="text-body text-ink">Latest applied migration</dt>
                <dd class="text-meta text-ink-muted">
                  {{ s.database.appliedMigrationCount }} applied. Whether any are <em>pending</em> cannot be
                  known from here — that needs the migration files on disk.
                </dd>
              </div>
              <dd class="text-body tabular-nums text-ink-soft">{{ s.database.latestAppliedMigration }}</dd>
            </div>
          }
          @if (s.database.detail) {
            <div class="px-4 py-3"><dd class="text-body text-ink-soft">{{ s.database.detail }}</dd></div>
          }
        </dl>
      </section>

      <section class="mt-6 max-w-2xl">
        <h2 class="text-meta font-semibold uppercase tracking-wide text-ink-muted">This gateway</h2>
        <dl class="mt-2 divide-y divide-line rounded-xl border border-line">
          <div class="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <dt class="text-body text-ink">Platform API</dt>
              <dd class="text-meta text-ink-muted">Needed for every super admin write; reads work without it.</dd>
            </div>
            <dd>
              <span [class]="badge(s.gateway.platformApiConfigured)">
                {{ s.gateway.platformApiConfigured ? 'Configured' : 'Not configured' }}
              </span>
            </dd>
          </div>
        </dl>
        @if (!s.gateway.platformApiConfigured) {
          <p class="mt-2 text-meta text-ink-muted">
            Until this is set, creating, editing, deleting and impersonation all answer 503. Set
            <code class="rounded bg-panel px-1">gateway.platform.*</code> in the gateway's local
            configuration.
          </p>
        }
      </section>

      <!-- Said out loud, so a shorter page than Chatwoot's does not read as a fault. -->
      <section class="mt-8 max-w-2xl">
        <h2 class="text-meta font-semibold uppercase tracking-wide text-ink-muted">Not shown here</h2>
        <p class="mt-1 text-meta text-ink-muted">
          Chatwoot's own status page reports these. They are not reachable from this architecture,
          and each line says why rather than leaving a gap.
        </p>
        <dl class="mt-2 divide-y divide-line rounded-xl border border-line bg-panel">
          @for (m of s.unavailableMetrics; track m.metric) {
            <div class="px-4 py-3">
              <dt class="text-body font-medium text-ink-soft">{{ m.metric }}</dt>
              <dd class="mt-0.5 text-meta text-ink-muted">{{ m.reason }}</dd>
            </div>
          }
        </dl>
      </section>
    } @else {
      <p class="mt-6 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminStatus {
  private readonly service = inject(SuperAdminDashboardService);

  protected readonly status = signal<InstanceStatus | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.service.instance().subscribe({
      next: (s) => this.status.set(s),
      error: (err) => this.error.set(ApiError.from(err).detail),
    });
  }

  protected badge(ok: boolean): string {
    const base = 'rounded-full px-2 py-0.5 text-meta font-medium ';
    return ok ? base + 'bg-ok-muted text-ok-ink' : base + 'bg-warn-muted text-warn-ink';
  }
}
