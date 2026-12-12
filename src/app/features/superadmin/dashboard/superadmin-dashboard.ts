import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { DashboardStats, SuperAdminDashboardService } from '../../../core/services/superadmin-dashboard.service';

/** Geometry of the inline chart. Fixed viewBox; the SVG scales to its container. */
const CHART = { width: 720, height: 160, padding: 4 };

/**
 * Instance-wide figures, mirroring Chatwoot's own super admin dashboard.
 *
 * The chart is hand-drawn SVG rather than a charting library: it is one series of thirty bars,
 * and a dependency for that would be more code than the bars. It also keeps the figures and
 * their caveats in one place — the estimate marker on the conversation count matters as much as
 * the count.
 */
@Component({
  selector: 'app-superadmin-dashboard',
  imports: [RouterLink],
  template: `
    <div class="flex items-center gap-3">
      <h1 class="font-display text-display-lg font-semibold text-ink">Dashboard</h1>
      <button type="button" (click)="refresh()" [disabled]="busy()"
              class="ms-auto rounded-lg border border-line-strong px-3 py-1.5 text-body disabled:opacity-50">
        {{ busy() ? 'Recomputing…' : 'Recompute now' }}
      </button>
    </div>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (stats(); as s) {
      <div class="mt-5 flex flex-wrap divide-x divide-line overflow-hidden rounded-xl border border-line bg-panel-raised rtl:divide-x-reverse">
        <a routerLink="/superadmin/accounts"
           class="min-w-36 flex-1 px-4 py-3 transition hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
          <span class="block text-micro uppercase tracking-wide text-ink-muted">Accounts</span>
          <span class="mt-0.5 block text-display font-semibold tabular-nums text-ink">{{ s.accounts }}</span>
        </a>
        <a routerLink="/superadmin/users"
           class="min-w-36 flex-1 px-4 py-3 transition hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
          <span class="block text-micro uppercase tracking-wide text-ink-muted">Users</span>
          <span class="mt-0.5 block text-display font-semibold tabular-nums text-ink">{{ s.users }}</span>
        </a>
        <div class="min-w-36 flex-1 px-4 py-3">
          <span class="block text-micro uppercase tracking-wide text-ink-muted">Inboxes</span>
          <span class="mt-0.5 block text-display font-semibold tabular-nums text-ink">{{ s.inboxes }}</span>
        </div>
        <div class="min-w-36 flex-1 px-4 py-3">
          <span class="block text-micro uppercase tracking-wide text-ink-muted">
            Conversations@if (s.conversationsEstimated) {<span
              class="normal-case tracking-normal"
              title="Read from Postgres planner statistics, as Chatwoot's own dashboard does — an exact count scans the whole table"> (estimated)</span>}
          </span>
          <span class="mt-0.5 block text-display font-semibold tabular-nums text-ink">
            @if (s.conversationsEstimated) { ~ }{{ s.conversations }}
          </span>
        </div>
      </div>

      <section class="mt-6 rounded-lg border border-line bg-panel-raised p-4">
        <div class="flex items-baseline gap-2">
          <h2 class="text-body font-semibold text-ink">Conversations started</h2>
          <span class="text-meta text-ink-muted">last 30 days (UTC)</span>
          <span class="ms-auto text-meta text-ink-muted">{{ total() }} total</span>
        </div>

        @if (peak() === 0) {
          <p class="mt-4 text-body text-ink-muted">No conversations were started in this window.</p>
        } @else {
          <svg [attr.viewBox]="viewBox" class="mt-3 h-40 w-full" role="img"
               [attr.aria-label]="'Conversations started per day over the last 30 days. Peak ' + peak() + '.'">
            @for (bar of bars(); track bar.day) {
              <rect [attr.x]="bar.x" [attr.y]="bar.y" [attr.width]="bar.width" [attr.height]="bar.height"
                    rx="1" class="fill-brand">
                <title>{{ bar.day }}: {{ bar.conversations }}</title>
              </rect>
            }
          </svg>
          <div class="mt-1 flex justify-between text-micro text-ink-muted">
            <span>{{ firstDay() }}</span>
            <span>peak {{ peak() }}</span>
            <span>{{ lastDay() }}</span>
          </div>
        }
      </section>

      <p class="mt-4 text-meta text-ink-muted">
        Computed {{ s.computedAt }}. The gateway caches these for 30 minutes, the same window
        Chatwoot uses, because an exact conversation count scans the whole table.
      </p>
    } @else {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminDashboard {
  private readonly service = inject(SuperAdminDashboardService);

  protected readonly viewBox = `0 0 ${CHART.width} ${CHART.height}`;
  protected readonly stats = signal<DashboardStats | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly total = computed(() =>
    (this.stats()?.conversationsByDay ?? []).reduce((sum, d) => sum + d.conversations, 0),
  );

  protected readonly peak = computed(() =>
    Math.max(0, ...(this.stats()?.conversationsByDay ?? []).map((d) => d.conversations)),
  );

  protected readonly firstDay = computed(() => this.stats()?.conversationsByDay?.[0]?.day ?? '');

  protected readonly lastDay = computed(() => {
    const days = this.stats()?.conversationsByDay ?? [];
    return days.length ? days[days.length - 1].day : '';
  });

  /**
   * Bar geometry, scaled to the peak rather than to a fixed maximum.
   *
   * A day with one conversation still gets a visible bar: a sub-pixel rectangle would read as
   * zero, which is a different fact.
   */
  protected readonly bars = computed(() => {
    const days = this.stats()?.conversationsByDay ?? [];
    const peak = this.peak();
    if (days.length === 0 || peak === 0) return [];

    const usable = CHART.height - CHART.padding * 2;
    const slot = CHART.width / days.length;

    return days.map((d, i) => {
      const height = d.conversations === 0 ? 0 : Math.max(2, (d.conversations / peak) * usable);
      return {
        day: d.day,
        conversations: d.conversations,
        x: i * slot + slot * 0.15,
        width: slot * 0.7,
        y: CHART.height - CHART.padding - height,
        height,
      };
    });
  });

  constructor() {
    this.load(false);
  }

  protected refresh(): void {
    this.load(true);
  }

  private load(recompute: boolean): void {
    this.busy.set(true);
    this.error.set(null);

    const request = recompute ? this.service.refresh() : this.service.stats();
    request.subscribe({
      next: (s) => {
        this.busy.set(false);
        this.stats.set(s);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }
}
