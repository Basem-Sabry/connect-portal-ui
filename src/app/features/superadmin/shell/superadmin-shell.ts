import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { environment } from '@env/environment';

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
/**
 * Which instance this console is pointed at, read from the gateway origin rather than from a
 * build flag.
 *
 * `environment.production` is true in the file that also points at localhost, so it says
 * nothing about where an operator actually is. The host is the only thing that cannot lie, and
 * an operator about to change every account on an instance should be able to read it without
 * opening devtools.
 */
function instanceLabelFrom(origin: string): string {
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return origin;
  }
  return /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? `local · ${host}` : host;
}

@Component({
  selector: 'app-superadmin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="flex h-full flex-col">
      <header class="flex items-center gap-3 border-b border-line-strong bg-slab-raised px-4 py-2.5 text-on-slab">
        <span class="rounded bg-slab px-1.5 py-0.5 text-micro font-bold uppercase tracking-wide text-on-slab ring-1 ring-white/15">
          Super admin
        </span>
        <span class="text-body text-on-slab-muted">
          Platform-wide — every account on this instance. Everything you do here is written to the
          audit log.
        </span>
        <span class="ms-auto flex shrink-0 items-center gap-2">
          <span class="font-mono text-meta text-on-slab-muted" [title]="'Gateway: ' + gatewayOrigin">
            {{ instanceLabel }}
          </span>
          <a routerLink="/inbox" class="text-body text-on-slab-muted underline hover:text-on-slab">
            Leave super admin
          </a>
        </span>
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
  protected readonly gatewayOrigin = environment.gatewayOrigin;
  protected readonly instanceLabel = instanceLabelFrom(environment.gatewayOrigin);
}
