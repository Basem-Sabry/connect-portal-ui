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
      <header class="flex items-center gap-3 border-b border-line-strong bg-slab px-4 py-2.5 text-white">
        <span class="rounded bg-warn-strong px-1.5 py-0.5 text-micro font-bold uppercase tracking-wide text-on-warn">
          Super admin
        </span>
        <span class="text-body text-on-slab-muted">Platform-wide — every account on this instance</span>
        <a routerLink="/inbox" class="ms-auto text-body text-on-slab-muted underline hover:text-white">
          Leave super admin
        </a>
      </header>

      <div class="flex min-h-0 flex-1">
        <nav class="w-52 shrink-0 border-r border-line bg-panel p-2">
          <a routerLink="/superadmin/dashboard" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Dashboard
          </a>
          <a routerLink="/superadmin/accounts" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Accounts
          </a>
          <a routerLink="/superadmin/users" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Users
          </a>
          <a routerLink="/superadmin/status" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Instance status
          </a>
          <a routerLink="/superadmin/agent-bots" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Agent bots
          </a>
          <a routerLink="/superadmin/settings" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
            Instance settings
          </a>
          <a routerLink="/superadmin/audit" routerLinkActive="bg-panel-raised font-semibold shadow-sm"
             class="mt-0.5 block rounded-lg px-3 py-2 text-body text-ink-soft hover:bg-panel-raised">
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
