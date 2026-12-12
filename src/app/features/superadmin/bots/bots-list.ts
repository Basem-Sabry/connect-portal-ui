import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { AgentBot, SuperAdminConfigService } from '../../../core/services/superadmin-config.service';

/**
 * Every agent bot on the instance.
 *
 * Read from the database rather than the Platform API's index, which returns only the bots
 * registered as permissibles — the same drift that affects accounts and users.
 *
 * No token is fetched here. Revealing one is a per-bot action on the detail page, and the
 * gateway logs it.
 */
@Component({
  selector: 'app-superadmin-bots',
  imports: [RouterLink],
  template: `
    <div class="flex items-center gap-3">
      <h1 class="font-display text-display-lg font-semibold text-ink">Agent bots</h1>
      @if (bots(); as list) {
        <span class="rounded-full bg-panel px-2 py-0.5 text-meta text-ink-soft">{{ list.length }}</span>
      }
      <a routerLink="/superadmin/agent-bots/new"
         class="ms-auto rounded-lg bg-brand px-3 py-1.5 text-body font-medium text-white hover:bg-brand-hover">
        New bot
      </a>
    </div>

    <p class="mt-2 max-w-2xl text-body text-ink-muted">
      A bot receives conversation events at its webhook URL and replies through the API. A bot with
      no account is instance-wide and can be assigned to any account's inbox.
    </p>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-body text-danger-ink">{{ message }}</p>
    } @else if (bots(); as list) {
      @if (list.length === 0) {
        <p class="mt-6 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-body text-ink-muted">
          No agent bots yet.
        </p>
      } @else {
        <table class="mt-4 w-full border-separate border-spacing-0 text-body">
          <thead class="text-left text-meta uppercase tracking-wide text-ink-muted">
            <tr>
              <th class="border-b border-line py-2 pe-3 font-medium">Bot</th>
              <th class="border-b border-line py-2 pe-3 font-medium">Account</th>
              <th class="border-b border-line py-2 font-medium">Webhook</th>
            </tr>
          </thead>
          <tbody>
            @for (b of list; track b.id) {
              <tr class="hover:bg-panel">
                <td class="border-b border-line py-2 pe-3">
                  <a [routerLink]="['/superadmin/agent-bots', b.id]"
                     class="font-medium text-brand-ink hover:underline">{{ b.name }}</a>
                  <span class="ms-1.5 text-meta text-ink-muted">#{{ b.id }}</span>
                  @if (b.botType !== 'webhook') {
                    <span class="ms-2 rounded bg-panel px-1.5 py-0.5 text-micro text-ink-soft">{{ b.botType }}</span>
                  }
                  @if (!b.manageable) {
                    <span class="ms-2 rounded bg-warn-muted px-1.5 py-0.5 text-micro text-warn-ink"
                          title="Not registered with the platform app, so Chatwoot will refuse any change">
                      read-only
                    </span>
                  }
                </td>
                <td class="border-b border-line py-2 pe-3">
                  @if (b.global) {
                    <span class="rounded bg-brand-soft px-1.5 py-0.5 text-micro font-medium text-brand-ink">
                      instance-wide
                    </span>
                  } @else {
                    {{ b.accountName }} <span class="text-meta text-ink-muted">#{{ b.accountId }}</span>
                  }
                </td>
                <td class="border-b border-line py-2 font-mono text-meta text-ink-muted">{{ b.outgoingUrl }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    } @else {
      <p class="mt-4 text-body text-ink-muted">Loading…</p>
    }
  `,
})
export class SuperAdminBotsList {
  private readonly service = inject(SuperAdminConfigService);

  readonly bots = signal<AgentBot[] | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    this.service.bots().subscribe({
      next: (list) => this.bots.set(list),
      error: (err) => this.error.set(ApiError.from(err).detail),
    });
  }
}
