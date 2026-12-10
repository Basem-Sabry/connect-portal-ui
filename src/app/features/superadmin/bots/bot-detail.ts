import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { AgentBot, SuperAdminConfigService } from '../../../core/services/superadmin-config.service';

/**
 * One agent bot: rename it, repoint its webhook, reveal its token, or delete it.
 *
 * The token is masked until the operator asks for it. That is not decoration — the gateway does
 * not fetch it at all until then, and records the reveal when it does.
 */
@Component({
  selector: 'app-superadmin-bot-detail',
  imports: [FormsModule, RouterLink],
  template: `
    <a routerLink="/superadmin/agent-bots" class="text-sm text-brand-700 hover:underline">← Agent bots</a>

    @if (error(); as message) {
      <p class="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ message }}</p>
    }

    @if (bot(); as b) {
      <div class="mt-3 flex items-center gap-3">
        <h1 class="text-xl font-semibold text-ink-900">{{ b.name }}</h1>
        <span class="text-sm text-ink-400">#{{ b.id }}</span>
        @if (b.global) {
          <span class="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700">instance-wide</span>
        }
        @if (!b.manageable) {
          <span class="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">read-only</span>
        }
      </div>

      @if (!b.manageable) {
        <p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          This bot is not registered with the platform app, so Chatwoot will refuse any change to it.
          Run the permissibles backfill to manage it from here.
        </p>
      }

      <dl class="mt-4 grid max-w-xl grid-cols-[10rem_1fr] gap-y-2 text-sm">
        <dt class="text-ink-500">Account</dt>
        <dd class="text-ink-900">{{ b.global ? 'None — instance-wide' : b.accountName + ' #' + b.accountId }}</dd>
        <dt class="text-ink-500">Type</dt>
        <dd class="text-ink-900">{{ b.botType }}</dd>
        <dt class="text-ink-500">Created</dt>
        <dd class="text-ink-900">{{ b.createdAt }}</dd>
      </dl>

      <h2 class="mt-8 text-sm font-semibold uppercase tracking-wide text-ink-500">Access token</h2>
      <p class="mt-1 max-w-xl text-sm text-ink-500">
        The bot authenticates to Chatwoot's API with this. Treat it like a password — anyone holding
        it can act as the bot.
      </p>

      @if (b.tokenUnavailable; as why) {
        <p class="mt-2 max-w-xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {{ why }}
        </p>
      } @else if (b.accessToken; as token) {
        <div class="mt-2 flex max-w-xl items-center gap-2">
          <code class="flex-1 overflow-x-auto rounded-lg bg-ink-900 px-3 py-2 font-mono text-xs text-ink-50">{{ token }}</code>
          <button type="button" (click)="hideToken()"
                  class="rounded-lg border border-ink-200 px-3 py-1.5 text-sm text-ink-700 hover:bg-surface-muted">
            Hide
          </button>
        </div>
      } @else {
        <button type="button" (click)="revealToken()" [disabled]="revealing()"
                class="mt-2 rounded-lg border border-ink-200 px-3 py-1.5 text-sm text-ink-700 hover:bg-surface-muted disabled:opacity-50">
          {{ revealing() ? 'Fetching…' : 'Reveal token' }}
        </button>
      }

      @if (b.manageable) {
        <h2 class="mt-8 text-sm font-semibold uppercase tracking-wide text-ink-500">Edit</h2>
        <form (ngSubmit)="save()" class="mt-2 max-w-lg space-y-3">
          <label class="block">
            <span class="text-sm font-medium text-ink-700">Name</span>
            <input [(ngModel)]="name" name="name"
                   class="mt-1 w-full rounded-lg border border-ink-200 px-3 py-1.5 text-sm" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-ink-700">Webhook URL</span>
            <input [(ngModel)]="outgoingUrl" name="outgoingUrl" type="url"
                   class="mt-1 w-full rounded-lg border border-ink-200 px-3 py-1.5 text-sm" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-ink-700">Description</span>
            <input [(ngModel)]="description" name="description"
                   class="mt-1 w-full rounded-lg border border-ink-200 px-3 py-1.5 text-sm" />
          </label>
          <button type="submit" [disabled]="saving()"
                  class="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
            {{ saving() ? 'Saving…' : 'Save changes' }}
          </button>
          @if (saved()) {
            <span class="ml-2 text-sm text-green-700">Saved.</span>
          }
        </form>

        <h2 class="mt-8 text-sm font-semibold uppercase tracking-wide text-red-600">Delete</h2>
        <p class="mt-1 max-w-xl text-sm text-ink-500">
          Deleting a bot is immediate and cannot be undone — Chatwoot destroys the record rather
          than queueing a job. Any inbox using it stops receiving bot replies.
        </p>
        @if (confirmingDelete()) {
          <div class="mt-2 flex items-center gap-2">
            <button type="button" (click)="remove()" [disabled]="deleting()"
                    class="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
              {{ deleting() ? 'Deleting…' : 'Yes, delete ' + b.name }}
            </button>
            <button type="button" (click)="confirmingDelete.set(false)"
                    class="rounded-lg border border-ink-200 px-3 py-1.5 text-sm text-ink-700 hover:bg-surface-muted">
              Cancel
            </button>
          </div>
        } @else {
          <button type="button" (click)="confirmingDelete.set(true)"
                  class="mt-2 rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50">
            Delete bot
          </button>
        }
      }
    } @else if (!error()) {
      <p class="mt-4 text-sm text-ink-400">Loading…</p>
    }
  `,
})
export class SuperAdminBotDetail {
  private readonly service = inject(SuperAdminConfigService);
  private readonly router = inject(Router);

  /** Bound from the route by `withComponentInputBinding()`. */
  readonly id = input.required<string>();

  readonly bot = signal<AgentBot | null>(null);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly revealing = signal(false);
  readonly confirmingDelete = signal(false);
  readonly deleting = signal(false);

  name = '';
  outgoingUrl = '';
  description = '';

  ngOnInit(): void {
    this.load(false);
  }

  private load(withToken: boolean): void {
    this.service.bot(Number(this.id()), withToken).subscribe({
      next: (b) => {
        this.bot.set(b);
        this.name = b.name ?? '';
        this.outgoingUrl = b.outgoingUrl ?? '';
        this.description = b.description ?? '';
        this.revealing.set(false);
      },
      error: (err) => {
        this.revealing.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }

  revealToken(): void {
    this.revealing.set(true);
    this.load(true);
  }

  /** Drops the token from memory as well as from the screen. */
  hideToken(): void {
    const current = this.bot();
    if (!current) return;
    const { accessToken, ...rest } = current;
    this.bot.set(rest);
  }

  save(): void {
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);

    this.service
      .updateBot(Number(this.id()), {
        name: this.name.trim(),
        outgoingUrl: this.outgoingUrl.trim(),
        description: this.description.trim(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.set(true);
          this.load(false);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(ApiError.from(err).detail);
        },
      });
  }

  remove(): void {
    this.deleting.set(true);
    this.service.deleteBot(Number(this.id())).subscribe({
      next: () => this.router.navigate(['/superadmin/agent-bots']),
      error: (err) => {
        this.deleting.set(false);
        this.error.set(ApiError.from(err).detail);
      },
    });
  }
}
