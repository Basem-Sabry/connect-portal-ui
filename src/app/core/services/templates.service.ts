import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { WhatsAppTemplate } from '../models/template.model';
import { InboxesService } from './inboxes.service';

/**
 * WhatsApp message templates, loaded from Chatwoot per inbox.
 *
 * Templates are how you reopen a conversation whose 24-hour customer-care window has closed,
 * so this is not cosmetic: without an approved template the composer has nothing to offer.
 *
 * Chatwoot proxies Meta's shape, which differs from this app's model in three ways handled here:
 *  - Meta's `id` is a STRING; a local sequential number is assigned and Meta's kept as
 *    `externalId`, because sending needs the real one.
 *  - The body is inside `components[]` under the entry whose `type` is `BODY`.
 *  - Variables are unnamed. Meta emits `{{1}}`, `{{2}}` only, so labels are generated
 *    positionally rather than guessed.
 */
@Injectable({ providedIn: 'root' })
export class TemplatesService {
  private readonly http = inject(HttpClient);
  private readonly inboxes = inject(InboxesService);

  private readonly _templates = signal<WhatsAppTemplate[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly templates = this._templates.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private nextId = 1;

  constructor() {
    void this.load();
  }

  /**
   * Loads templates for every visible inbox and merges them.
   *
   * An inbox with no WhatsApp credentials returns an empty list rather than failing, so a
   * partially configured account still shows whatever templates do exist.
   */
  async load(): Promise<void> {
    if (this._loading()) return;
    this._loading.set(true);
    this._error.set(null);

    try {
      // Templates are per-inbox, so the inbox list has to exist first. load() is idempotent,
      // so awaiting it here is safe whether or not something else already triggered it.
      await this.inboxes.load();
      // message_templates exists only on WhatsApp channels; asking an API or Email inbox
      // returns 422, so they are skipped rather than failed and swallowed.
      const inboxes = this.inboxes.inboxes().filter((i) => (i.channelType ?? '').includes('Whatsapp'));
      const results = await Promise.all(
        inboxes.map((inbox) =>
          firstValueFrom(
            this.http.get<{ payload: unknown[] }>(`${environment.api}/inboxes/${inbox.id}/message_templates`),
          )
            .then((res) => ({ inboxId: inbox.id, payload: res?.payload ?? [] }))
            // One inbox without templates must not blank the whole list.
            .catch(() => ({ inboxId: inbox.id, payload: [] as unknown[] })),
        ),
      );

      this.nextId = 1;
      const merged: WhatsAppTemplate[] = [];
      for (const { inboxId, payload } of results) {
        for (const raw of payload) {
          const template = this.mapTemplate(raw, inboxId);
          // Only APPROVED templates can actually be sent; showing the rest invites a failure.
          if (template && template.status === 'APPROVED') merged.push(template);
        }
      }
      this._templates.set(merged);
    } catch (err) {
      this._error.set(err instanceof Error ? err.message : 'Could not load templates');
    } finally {
      this._loading.set(false);
    }
  }

  /** Asks Chatwoot to re-pull templates from Meta, then reloads. */
  async sync(inboxId: number): Promise<void> {
    try {
      await firstValueFrom(this.http.post<unknown>(`${environment.api}/inboxes/${inboxId}/sync_templates`, {}));
    } catch {
      // Sync is best-effort; the reload below still shows whatever Chatwoot already had.
    }
    await this.load();
  }

  renderBody(templateId: number, variables: string[]): string {
    const template = this._templates().find((t) => t.id === templateId);
    if (!template) return '';
    return template.variables.reduce<string>(
      (text, _label, index) => text.replace(`{{${index + 1}}}`, variables[index] || `{{${index + 1}}}`),
      template.body,
    );
  }

  private mapTemplate(raw: unknown, inboxId: number): WhatsAppTemplate | null {
    const d = (raw ?? {}) as Record<string, unknown>;
    const components = Array.isArray(d['components']) ? (d['components'] as Record<string, unknown>[]) : [];
    const body = components.find((c) => String(c['type']).toUpperCase() === 'BODY');
    const text = String(body?.['text'] ?? '');
    if (!text) return null;

    // Meta names nothing, so labels come from the placeholders actually present in the body.
    const placeholders = [...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    const highest = placeholders.length > 0 ? Math.max(...placeholders) : 0;
    const variables = Array.from({ length: highest }, (_, i) => `Value ${i + 1}`);

    const category = String(d['category'] ?? 'UTILITY').toUpperCase();

    return {
      id: this.nextId++,
      name: String(d['name'] ?? ''),
      language: String(d['language'] ?? 'en'),
      category: (['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(category)
        ? category
        : 'UTILITY') as WhatsAppTemplate['category'],
      body: text,
      variables,
      externalId: String(d['id'] ?? ''),
      inboxId,
      status: String(d['status'] ?? ''),
    };
  }
}
