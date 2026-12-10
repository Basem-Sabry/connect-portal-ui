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
      <h1 class="text-xl font-semibold text-ink-900">Agent bots</h1>
      @if (bots(); as list) {
        <span class="rounded-full bg-ink-100 px-2 py-0.5 text-xs text-ink-600">{{ list.length }}</span>
      }
      <a routerLink="/superadmin/agent-bots/new"
         class="ml-auto rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
        New bot
      </a>
    </div>

    <p class="mt-2 max-w-2xl text-sm text-ink-500">
      A bot receives conversation events at its webhook URL and replies through the API. A bot with
      no account is instance-wide and can be assigned to any account's inbox.
    </p>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ message }}</p>
    } @else if (bots(); as list) {
      @if (list.length === 0) {
        <p class="mt-6 rounded-lg border border-dashed border-ink-200 px-4 py-8 text-center text-sm text-ink-500">
          No agent bots yet.
        </p>
      } @else {
        <table class="mt-4 w-full border-separate border-spacing-0 text-sm">
          <thead class="text-left text-xs uppercase tracking-wide text-ink-400">
            <tr>
              <th class="border-b border-ink-100 py-2 pr-3 font-medium">Bot</th>
              <th class="border-b border-ink-100 py-2 pr-3 font-medium">Account</th>
              <th class="border-b border-ink-100 py-2 font-medium">Webhook</th>
            </tr>
          </thead>
          <tbody>
            @for (b of list; track b.id) {
              <tr class="hover:bg-surface-muted">
                <td class="border-b border-ink-50 py-2 pr-3">
                  <a [routerLink]="['/superadmin/agent-bots', b.id]"
                     class="font-medium text-brand-700 hover:underline">{{ b.name }}</a>
                  <span class="ml-1.5 text-xs text-ink-400">#{{ b.id }}</span>
                  @if (b.botType !== 'webhook') {
                    <span class="ml-2 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-600">{{ b.botType }}</span>
                  }
                  @if (!b.manageable) {
                    <span class="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800"
                          title="Not registered with the platform app, so Chatwoot will refuse any change">
                      read-only
                    </span>
                  }
                </td>
                <td class="border-b border-ink-50 py-2 pr-3">
                  @if (b.global) {
                    <span class="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700">
                      instance-wide
                    </span>
                  } @else {
                    {{ b.accountName }} <span class="text-xs text-ink-400">#{{ b.accountId }}</span>
                  }
                </td>
                <td class="border-b border-ink-50 py-2 font-mono text-xs text-ink-500">{{ b.outgoingUrl }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    } @else {
      <p class="mt-4 text-sm text-ink-400">Loading…</p>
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
