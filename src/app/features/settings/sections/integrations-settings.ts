import { Component, computed, inject, signal } from '@angular/core';
import {
  WEBHOOK_EVENTS,
  Webhook,
  WebhooksService,
} from '../../../core/services/webhooks.service';
import { IntegrationApp, IntegrationsService } from '../../../core/services/integrations.service';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-integrations-settings',
  imports: [Modal],
  templateUrl: './integrations-settings.html',
  host: { class: 'block' },
})
export class IntegrationsSettings {
  protected readonly webhooksService = inject(WebhooksService);
  protected readonly integrationsService = inject(IntegrationsService);
  protected readonly EVENTS = WEBHOOK_EVENTS;

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Webhook | null>(null);
  protected readonly confirmingDelete = signal<Webhook | null>(null);
  protected readonly disconnecting = signal<{ app: IntegrationApp; hookId: number } | null>(null);
  protected readonly busy = signal(false);

  protected readonly name = signal('');
  protected readonly url = signal('');
  protected readonly subscriptions = signal<string[]>([]);

  /** Which secrets the viewer has chosen to reveal. Masked until asked for, never logged. */
  protected readonly revealed = signal<number[]>([]);
  protected readonly copiedId = signal<number | null>(null);

  protected readonly urlError = computed(() => {
    const value = this.url().trim();
    if (!value) return 'A URL is required.';
    if (!/^https?:\/\/.+/i.test(value)) return 'Must start with http:// or https://';
    return null;
  });

  protected readonly canSave = computed(
    () => this.urlError() === null && this.subscriptions().length > 0,
  );

  /** Apps the installation offers, with connected ones first so status reads at a glance. */
  protected readonly apps = computed(() =>
    [...this.integrationsService.apps()].sort((a, b) => b.hooks.length - a.hooks.length),
  );

  constructor() {
    void this.webhooksService.load();
    void this.integrationsService.load();
  }

  // ---------------------------------------------------------------- webhooks

  eventLabel(value: string): string {
    return WEBHOOK_EVENTS.find((e) => e.value === value)?.label ?? value;
  }

  isSubscribed(value: string): boolean {
    return this.subscriptions().includes(value);
  }

  toggleEvent(value: string): void {
    this.subscriptions.update((list) =>
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );
  }

  openCreate(): void {
    this.editing.set(null);
    this.name.set('');
    this.url.set('');
    // Chatwoot requires at least one, and these four are what a typical relay needs.
    this.subscriptions.set(['conversation_created', 'conversation_updated', 'message_created', 'message_updated']);
    this.formOpen.set(true);
  }

  openEdit(webhook: Webhook): void {
    this.editing.set(webhook);
    this.name.set(webhook.name);
    this.url.set(webhook.url);
    this.subscriptions.set([...webhook.subscriptions]);
    this.formOpen.set(true);
  }

  close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.busy.set(true);

    const input = { name: this.name(), url: this.url(), subscriptions: this.subscriptions() };
    const current = this.editing();
    const ok = current
      ? await this.webhooksService.update(current.id, input)
      : await this.webhooksService.create(input);

    this.busy.set(false);
    if (ok) this.close();
  }

  async confirmDelete(): Promise<void> {
    const webhook = this.confirmingDelete();
    if (!webhook) return;
    this.busy.set(true);
    const ok = await this.webhooksService.remove(webhook.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }

  // ---------------------------------------------------------------- secret

  isRevealed(id: number): boolean {
    return this.revealed().includes(id);
  }

  toggleReveal(id: number): void {
    this.revealed.update((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  }

  async copySecret(webhook: Webhook): Promise<void> {
    try {
      await navigator.clipboard.writeText(webhook.secret);
      this.copiedId.set(webhook.id);
      setTimeout(() => this.copiedId.set(null), 2000);
    } catch {
      // Clipboard access can be refused; revealing the value is the fallback.
      this.toggleReveal(webhook.id);
    }
  }

  // ---------------------------------------------------------------- apps

  async confirmDisconnect(): Promise<void> {
    const target = this.disconnecting();
    if (!target) return;
    this.busy.set(true);
    const ok = await this.integrationsService.disconnect(target.hookId);
    this.busy.set(false);
    if (ok) this.disconnecting.set(null);
  }
}
