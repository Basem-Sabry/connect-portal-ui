import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError } from '../../../core/http/api-error';
import {
  InstanceSettingsPage,
  PlatformAppsPage,
  SuperAdminConfigService,
} from '../../../core/services/superadmin-config.service';

/**
 * Instance settings and platform apps, read-only.
 *
 * Both panels say why they are read-only and link to Chatwoot's own super admin, because an
 * operator who cannot change something needs to know where they can.
 *
 * Most values are not displayed. That is not a mask over data we hold — the gateway never reads
 * them. This table holds the instance's Meta, Google, Shopify and OpenAI credentials, and a
 * name-matching rule that got one wrong would put a live secret in a browser.
 */
@Component({
  selector: 'app-superadmin-settings',
  imports: [FormsModule],
  template: `
    <h1 class="font-display text-display-lg font-semibold text-ink">Instance settings</h1>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (page(); as p) {
      <div class="mt-3 flex flex-wrap items-center gap-3 text-body">
        <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ p.total }} settings</span>
        <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ p.editableCount }} unlocked</span>
        <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ p.maskedCount }} values withheld</span>
        <a [href]="p.editInChatwootUrl" target="_blank" rel="noopener"
           class="ms-auto rounded-lg border border-line-strong px-3 py-1.5 text-body text-ink-soft hover:bg-panel">
          Edit in Chatwoot ↗
        </a>
      </div>

      <div class="mt-4 space-y-2">
        <p class="max-w-3xl rounded-lg border border-line-strong bg-panel px-3 py-2 text-body text-ink-soft">
          <span class="font-medium text-ink-soft">Read-only here.</span> {{ p.readOnlyReason }}
        </p>
        <p class="max-w-3xl rounded-lg border border-line-strong bg-panel px-3 py-2 text-body text-ink-soft">
          <span class="font-medium text-ink-soft">Values withheld.</span> {{ p.maskingReason }}
        </p>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-3">
        <input type="search" [ngModel]="query()" (ngModelChange)="query.set($event)"
               placeholder="Filter by name…"
               class="w-full max-w-sm rounded-lg border border-line-strong px-3 py-1.5 text-body" />
        <label class="flex items-center gap-1.5 text-body text-ink-soft">
          <input type="checkbox" [ngModel]="shownOnly()" (ngModelChange)="shownOnly.set($event)" name="shownOnly" />
          Only settings with a visible value
        </label>
      </div>

      <table class="mt-4 w-full border-separate border-spacing-0 text-body">
        <thead class="text-left text-meta uppercase tracking-wide text-ink-muted">
          <tr>
            <th class="border-b border-line py-2 pe-3 font-medium">Name</th>
            <th class="border-b border-line py-2 pe-3 font-medium">Value</th>
            <th class="border-b border-line py-2 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          @for (s of visible(); track s.name) {
            <tr class="hover:bg-panel">
              <td class="border-b border-line py-2 pe-3 font-mono text-meta text-ink-soft">{{ s.name }}</td>
              <td class="border-b border-line py-2 pe-3">
                @if (s.masked) {
                  <span class="text-ink-muted" title="Not read from the database">—</span>
                } @else {
                  <code class="break-all font-mono text-meta text-ink">{{ s.value }}</code>
                }
              </td>
              <td class="border-b border-line py-2">
                @if (!s.editable) {
                  <span class="me-1 rounded bg-panel px-1.5 py-0.5 text-micro text-ink-soft"
                        title="Locked in Chatwoot — not editable even there">locked</span>
                }
                @if (s.restartRequired) {
                  <span class="rounded bg-warn-muted px-1.5 py-0.5 text-micro text-warn-ink"
                        title="Changing this has no effect until Chatwoot restarts">needs restart</span>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
      @if (visible().length === 0) {
        <p class="mt-4 text-body text-ink-muted">Nothing matches that filter.</p>
      }
    } @else {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }

    <h2 class="mt-10 font-display text-display font-semibold text-ink">Platform apps</h2>
    @if (apps(); as a) {
      <p class="mt-1 max-w-3xl text-body text-ink-muted">{{ a.readOnlyReason }}</p>
      <table class="mt-3 w-full max-w-2xl border-separate border-spacing-0 text-body">
        <thead class="text-left text-meta uppercase tracking-wide text-ink-muted">
          <tr>
            <th class="border-b border-line py-2 pe-3 font-medium">App</th>
            <th class="border-b border-line py-2 pe-3 font-medium">Accounts granted</th>
            <th class="border-b border-line py-2 font-medium">Users granted</th>
          </tr>
        </thead>
        <tbody>
          @for (app of a.apps; track app.id) {
            <tr>
              <td class="border-b border-line py-2 pe-3 text-ink">
                {{ app.name }} <span class="text-meta text-ink-muted">#{{ app.id }}</span>
              </td>
              <td class="border-b border-line py-2 pe-3 text-ink">{{ app.grantedAccounts }}</td>
              <td class="border-b border-line py-2 text-ink">{{ app.grantedUsers }}</td>
            </tr>
          }
        </tbody>
      </table>
      <a [href]="a.manageInChatwootUrl" target="_blank" rel="noopener"
         class="mt-3 inline-block text-body text-brand-ink hover:underline">Manage in Chatwoot ↗</a>
    } @else if (appsError(); as message) {
      <p class="mt-2 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    }
  `,
})
export class SuperAdminSettings {
  private readonly service = inject(SuperAdminConfigService);

  readonly page = signal<InstanceSettingsPage | null>(null);
  readonly apps = signal<PlatformAppsPage | null>(null);
  readonly error = signal<string | null>(null);
  readonly appsError = signal<string | null>(null);

  readonly query = signal('');
  readonly shownOnly = signal(false);

  /** Filtered client-side: 116 rows arrive in one response, so a round trip per keystroke would be waste. */
  readonly visible = computed(() => {
    const all = this.page()?.settings ?? [];
    const needle = this.query().trim().toUpperCase();

    return all.filter(
      (s) => (!needle || s.name.includes(needle)) && (!this.shownOnly() || !s.masked),
    );
  });

  constructor() {
    // Two independent requests: platform apps failing should not blank the settings table.
    this.service.settings().subscribe({
      next: (p) => this.page.set(p),
      error: (err) => this.error.set(ApiError.from(err).detail),
    });

    this.service.platformApps().subscribe({
      next: (a) => this.apps.set(a),
      error: (err) => this.appsError.set(ApiError.from(err).detail),
    });
  }
}
