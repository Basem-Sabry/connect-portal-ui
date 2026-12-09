import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface IntegrationHook {
  id: number;
  appId: string;
  inboxId: number | null;
  status: boolean;
}

export interface IntegrationApp {
  id: string;
  name: string;
  description: string;
  shortDescription: string;
  /** Whether the installation offers this app at all, before any account connects it. */
  available: boolean;
  /** Connected per `account` or per `inbox`. */
  hookType: string;
  allowMultipleHooks: boolean;
  hooks: IntegrationHook[];
  /** Field names the app's settings form asks for; used to say what connecting needs. */
  requiredSettings: string[];
}

/**
 * Chatwoot's integration apps.
 *
 * Connecting one means POSTing a hook with that app's `settings`, and for every app on this
 * install those settings are an API key or equivalent credential. This service therefore
 * supports **listing and disconnecting**, not connecting: entering a third-party credential is
 * something the account owner does themselves, in Chatwoot, and no good comes of this app
 * handling it in transit.
 */
@Injectable({ providedIn: 'root' })
export class IntegrationsService {
  private readonly http = inject(HttpClient);

  private readonly _apps = signal<IntegrationApp[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly apps = this._apps.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload?: Record<string, unknown>[] }>(`${environment.api}/integrations/apps`),
      );
      this._apps.set((res?.payload ?? []).map(toApp));
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  /** Removes a connection. The app stays listed and can be reconnected from Chatwoot. */
  async disconnect(hookId: number): Promise<boolean> {
    this._error.set(null);
    try {
      await firstValueFrom(this.http.delete<unknown>(`${environment.api}/integrations/hooks/${hookId}`));
      await this.load();
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }
}

const toApp = (raw: Record<string, unknown>): IntegrationApp => {
  const schema = Array.isArray(raw['settings_form_schema']) ? raw['settings_form_schema'] : [];
  return {
    id: String(raw['id'] ?? ''),
    name: String(raw['name'] ?? ''),
    description: String(raw['description'] ?? ''),
    shortDescription: toShortDescription(raw),
    available: raw['enabled'] !== false,
    hookType: String(raw['hook_type'] ?? 'account'),
    allowMultipleHooks: raw['allow_multiple_hooks'] === true,
    hooks: (Array.isArray(raw['hooks']) ? raw['hooks'] : []).map((hook) => {
      const h = (hook ?? {}) as Record<string, unknown>;
      return {
        id: Number(h['id'] ?? 0),
        appId: String(h['app_id'] ?? ''),
        inboxId: h['inbox_id'] == null ? null : Number(h['inbox_id']),
        status: h['status'] !== false,
      };
    }),
    requiredSettings: schema
      .map((field) => (field ?? {}) as Record<string, unknown>)
      .filter((field) => String(field['validation'] ?? '') === 'required')
      .map((field) => String(field['label'] ?? field['name'] ?? '')),
  };
};

/**
 * Chatwoot ships some apps without a translated short description, and the API returns the
 * raw i18n miss ("Translation missing: en..."). Showing that would look like a bug in this app,
 * so the long description is used instead.
 */
const toShortDescription = (raw: Record<string, unknown>): string => {
  const short = String(raw['short_description'] ?? '');
  if (!short || short.startsWith('Translation missing')) {
    return String(raw['description'] ?? '');
  }
  return short;
};
