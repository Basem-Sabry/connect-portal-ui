import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface AccountInfo {
  id: number;
  name: string;
  locale: string;
  supportEmail: string;
  domain: string;
  timezone: string;
  /**
   * Chatwoot's own feature flags for this account.
   *
   * The settings menu is gated on these in Chatwoot itself, so reading them is what makes this
   * app's menu match rather than merely resemble: a section Chatwoot would hide stays hidden
   * here too, without a second list to keep in step.
   */
  features: Record<string, boolean>;
}

export interface AccountPatch {
  name?: string;
  locale?: string;
  domain?: string;
  supportEmail?: string;
}

/**
 * The Chatwoot account this session is signed into.
 *
 * `/api/account` returns the account directly - no `payload` envelope - which is a fourth
 * response shape in this API and easy to get wrong.
 */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);

  private readonly _account = signal<AccountInfo | null>(null);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly account = this._account.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();

  constructor() {
    void this.load();
  }

  /** Whether Chatwoot has this feature switched on for the account. */
  has(feature: string): boolean {
    return this._account()?.features?.[feature] === true;
  }

  readonly enabledFeatures = computed(() =>
    Object.entries(this._account()?.features ?? {})
      .filter(([, on]) => on)
      .map(([name]) => name),
  );

  async load(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>>(`${environment.api}/account`),
      );
      if (res) this._account.set(toAccount(res));
    } catch {
      // The header falls back to a neutral label; not worth failing a screen over.
    }
  }

  async update(patch: AccountPatch): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);

    const body: Record<string, unknown> = {};
    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.locale !== undefined) body['locale'] = patch.locale;
    if (patch.domain !== undefined) body['domain'] = patch.domain || null;
    if (patch.supportEmail !== undefined) body['support_email'] = patch.supportEmail || null;

    try {
      const res = await firstValueFrom(
        this.http.patch<Record<string, unknown>>(`${environment.api}/account`, body),
      );
      // The PATCH response is the updated account, so the signal is refreshed from it rather
      // than from the values we sent - Chatwoot normalises some of them.
      if (res) this._account.set(toAccount(res));
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    } finally {
      this._saving.set(false);
    }
  }
}

function toAccount(res: Record<string, unknown>): AccountInfo {
  const custom = (res['custom_attributes'] ?? {}) as Record<string, unknown>;
  const features = (res['features'] ?? {}) as Record<string, boolean>;
  return {
    id: Number(res['id'] ?? 0),
    name: String(res['name'] ?? ''),
    locale: String(res['locale'] ?? ''),
    supportEmail: res['support_email'] == null ? '' : String(res['support_email']),
    domain: res['domain'] == null ? '' : String(res['domain']),
    timezone: String(custom['timezone'] ?? ''),
    features,
  };
}
