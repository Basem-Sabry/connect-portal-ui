import { Component, computed, inject, signal } from '@angular/core';
import { ApiError } from '../../../core/http/api-error';
import {
  AuditEvent,
  AuditOutcome,
  AuditPage,
  SuperAdminAuditService,
} from '../../../core/services/superadmin-audit.service';

/**
 * The super admin audit trail.
 *
 * Every write and every impersonation on this surface is recorded, successes and refusals alike.
 * The refusals are the reason the page exists: one operator repeatedly trying to delete their own
 * account or impersonate another super admin says something that the successful actions do not.
 *
 * Read-only by design, and not just because there is no write endpoint. A trail an operator can
 * edit is not evidence, so there is deliberately nowhere here to delete or amend an entry.
 */
@Component({
  selector: 'app-superadmin-audit',
  template: `
    <div class="flex items-center gap-3">
      <h1 class="font-display text-display-lg font-semibold text-ink">Audit trail</h1>
      @if (page(); as p) {
        @if (p.total >= 0) {
          <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ p.total }}</span>
        }
      }
    </div>

    <p class="mt-2 max-w-2xl text-body text-ink-muted">
      Every write and every impersonation on this surface, newest first. Values that could be a
      credential are withheld before the entry is stored, so nothing here contains a token,
      secret or password.
    </p>

    @if (page(); as p) {
      @if (!p.durable) {
        <!-- The loudest thing on the page. "Nothing happened" and "nothing was kept" look
             identical in an empty table, and only one of them is reassuring. -->
        <div class="mt-4 rounded-lg border border-warn-line bg-warn-soft px-4 py-3">
          <p class="text-body font-medium text-warn-ink">This trail is not being kept.</p>
          <p class="mt-1 text-body text-warn-ink">{{ p.notice }}</p>
          <p class="mt-1 text-meta text-warn-ink">Backend: {{ p.backend }}</p>
        </div>
      }

      <div class="mt-4 flex items-center gap-2 text-body">
        <span class="text-ink-muted">Show</span>
        @for (choice of filters; track choice.value) {
          <button type="button" (click)="filter(choice.value)"
                  [class]="chip(choice.value)">{{ choice.label }}</button>
        }
        @if (p.outcome === 'refused' && p.total === 0) {
          <span class="ms-2 text-meta text-ink-muted">Nothing was refused.</span>
        }
      </div>
    }

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (page(); as p) {
      @if (p.events.length === 0) {
        <p class="mt-6 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-body text-ink-muted">
          @if (!p.durable) {
            Nothing can be shown, because nothing is being stored.
          } @else if (p.outcome) {
            No {{ p.outcome }} actions recorded.
          } @else {
            No actions recorded yet.
          }
        </p>
      } @else {
        <table class="mt-4 w-full border-separate border-spacing-0 text-body">
          <thead class="text-left text-meta uppercase tracking-wide text-ink-muted">
            <tr>
              <th class="border-b border-line py-2 pe-3 font-medium">When</th>
              <th class="border-b border-line py-2 pe-3 font-medium">Operator</th>
              <th class="border-b border-line py-2 pe-3 font-medium">Action</th>
              <th class="border-b border-line py-2 pe-3 font-medium">Target</th>
              <th class="border-b border-line py-2 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            @for (e of p.events; track $index) {
              <tr class="align-top hover:bg-panel">
                <td class="border-b border-line py-2 pe-3 whitespace-nowrap text-ink-soft">
                  {{ when(e.at) }}
                </td>
                <td class="border-b border-line py-2 pe-3">
                  {{ e.actorEmail }}
                  <span class="ms-1 text-meta text-ink-muted">#{{ e.actorUserId }}</span>
                  @if (e.requestIp) {
                    <div class="font-mono text-micro text-ink-muted">{{ e.requestIp }}</div>
                  }
                </td>
                <td class="border-b border-line py-2 pe-3">
                  <span class="font-mono text-meta">{{ e.action }}</span>
                  @if (e.outcome !== 'ok') {
                    <span [class]="badge(e.outcome)">{{ e.outcome }}</span>
                  }
                  @if (sensitive(e)) {
                    <span class="ms-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-micro font-medium text-brand-ink"
                          title="Reaches another user's data or removes something">sensitive</span>
                  }
                </td>
                <td class="border-b border-line py-2 pe-3 text-ink-soft">
                  @if (e.targetType) {
                    {{ e.targetType }}
                    @if (e.targetId !== null) {
                      <span class="text-meta text-ink-muted">#{{ e.targetId }}</span>
                    }
                  } @else {
                    <span class="text-ink-muted">—</span>
                  }
                </td>
                <td class="border-b border-line py-2 text-meta text-ink-muted">
                  @if (detail(e); as pairs) {
                    @for (pair of pairs; track pair) {
                      <div class="font-mono">{{ pair }}</div>
                    }
                  } @else {
                    <span class="text-ink-muted">—</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>

        <div class="mt-4 flex items-center gap-3 text-body">
          <button type="button" (click)="go(p.page - 1)" [disabled]="p.page <= 1"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Previous</button>
          <span class="text-ink-muted">
            @if (p.total >= 0) {
              Page {{ p.page }} of {{ lastPage(p) }}
            } @else {
              Page {{ p.page }}
            }
          </span>
          <!-- With an uncountable backend there is no last page to stop at, so the only honest
               guard is whether this page came back full. -->
          <button type="button" (click)="go(p.page + 1)" [disabled]="atEnd(p)"
                  class="rounded-lg border border-line-strong px-2.5 py-1 disabled:opacity-40">Next</button>
        </div>
      }
    } @else {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminAuditLog {
  private readonly service = inject(SuperAdminAuditService);

  protected readonly page = signal<AuditPage | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly outcome = signal<AuditOutcome | null>(null);

  protected readonly filters: { label: string; value: AuditOutcome | null }[] = [
    { label: 'Everything', value: null },
    { label: 'Refused', value: 'refused' },
    { label: 'Failed', value: 'failed' },
  ];

  /** Guards against an earlier, slower response overwriting a later one. */
  private latestRequest = 0;

  /**
   * Actions worth a second look.
   *
   * Not a security control — everything is recorded either way. It is so that scanning a page of
   * routine edits does not bury the impersonation in the middle of it.
   */
  private static readonly SENSITIVE = /^(impersonation\.|.*\.delete$|.*\.reveal$|membership\.remove$)/;

  constructor() {
    this.load(1);
  }

  protected filter(value: AuditOutcome | null): void {
    this.outcome.set(value);
    this.load(1);
  }

  protected go(page: number): void {
    this.load(page);
  }

  protected chip(value: AuditOutcome | null): string {
    const active = this.outcome() === value;
    return active
      ? 'rounded-lg border border-brand bg-brand-soft px-2.5 py-1 text-meta font-medium text-brand-ink'
      : 'rounded-lg border border-line-strong px-2.5 py-1 text-meta text-ink-soft hover:bg-panel';
  }

  protected badge(outcome: string): string {
    const tone =
      outcome === 'refused'
        ? 'bg-warn-muted text-warn-ink'
        : 'bg-danger-muted text-danger-ink';
    return `ms-1.5 rounded px-1.5 py-0.5 text-micro font-medium ${tone}`;
  }

  protected sensitive(event: AuditEvent): boolean {
    return SuperAdminAuditLog.SENSITIVE.test(event.action);
  }

  protected when(at: string): string {
    const parsed = new Date(at);
    // An unparseable timestamp is shown as it arrived rather than as "Invalid Date".
    if (Number.isNaN(parsed.getTime())) return at;
    return parsed.toLocaleString();
  }

  /** `detail` rendered as flat key=value lines, or null when there is nothing in it. */
  protected detail(event: AuditEvent): string[] | null {
    const entries = Object.entries(event.detail ?? {});
    if (entries.length === 0) return null;
    return entries.map(([key, value]) => `${key}=${this.render(value)}`);
  }

  protected lastPage(p: AuditPage): number {
    return Math.max(1, Math.ceil(p.total / p.pageSize));
  }

  protected atEnd(p: AuditPage): boolean {
    // A full page might be the last one; the next click then shows an empty page, which is
    // better than refusing to page at all on a backend that cannot count.
    if (p.total < 0) return p.events.length < p.pageSize;
    return p.page >= this.lastPage(p);
  }

  private render(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  private load(page: number): void {
    const request = ++this.latestRequest;
    this.error.set(null);

    this.service.list(page, this.outcome()).subscribe({
      next: (p) => {
        if (request === this.latestRequest) this.page.set(p);
      },
      error: (err) => {
        if (request === this.latestRequest) this.error.set(ApiError.from(err).detail);
      },
    });
  }
}
