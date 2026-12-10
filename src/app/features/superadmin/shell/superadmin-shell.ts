import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/**
 * Layout for the super admin surface.
 *
 * Deliberately styled apart from the agent and admin shells — a slate header rather than the
 * brand colour, and the instance name spelled out. This surface spans every tenant, and an
 * operator who has forgotten which one they are in is exactly how someone edits the wrong
 * account's settings.
 *
 * The sections below are added by later phases. Each is listed from the start, disabled, so the
 * shape of the surface is visible rather than appearing a piece at a time with no context.
 */
@Component({
  selector: 'app-superadmin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="flex h-full flex-col">
      <header class="flex items-center gap-3 border-b border-ink-800 bg-ink-900 px-4 py-2.5 text-white">
        <span class="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-900">
          Super admin
        </span>
        <span class="text-sm text-ink-300">Platform-wide — every account on this instance</span>
        <a routerLink="/inbox" class="ml-auto text-sm text-ink-300 underline hover:text-white">
          Leave super admin
        </a>
      </header>

      <div class="flex min-h-0 flex-1">
        <nav class="w-52 shrink-0 border-r border-ink-100 bg-surface-muted p-2">
          <a routerLink="/superadmin/dashboard" routerLinkActive="bg-white font-semibold shadow-sm"
             class="block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Dashboard
          </a>
          <a routerLink="/superadmin/accounts" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Accounts
          </a>
          <a routerLink="/superadmin/users" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Users
          </a>
          <a routerLink="/superadmin/status" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Instance status
          </a>
          <a routerLink="/superadmin/agent-bots" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Agent bots
          </a>
          <a routerLink="/superadmin/settings" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Instance settings
          </a>
          <a routerLink="/superadmin/audit" routerLinkActive="bg-white font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-white">
            Audit trail
          </a>
        </nav>

        <main class="min-h-0 flex-1 overflow-y-auto p-6">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class SuperAdminShell {
}
