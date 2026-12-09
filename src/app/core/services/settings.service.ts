import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';

export type ResolutionPolicy = 'reopen' | 'new-conversation';
export type TemplateAttribution = 'integration-user' | 'agent-marker';
export type WebsocketMode = 'direct' | 'proxied';
export type AssignmentMode = 'auto' | 'manual';

export interface AccountSettings {
  resolutionPolicy: ResolutionPolicy;
  coolOffHours: number;
  templateAttribution: TemplateAttribution;
  readReceiptsToCustomer: boolean;
  websocketMode: WebsocketMode;
  assignmentMode: AssignmentMode;
  csatOnResolve: boolean;
}

const DEFAULT_SETTINGS: AccountSettings = {
  resolutionPolicy: 'new-conversation',
  coolOffHours: 12,
  templateAttribution: 'integration-user',
  readReceiptsToCustomer: false,
  // The gateway relays the websocket, so this is what the deployment actually does.
  websocketMode: 'proxied',
  assignmentMode: 'auto',
  csatOnResolve: false,
};

const STORAGE_KEY = 'newui.settings';

/**
 * Account settings.
 *
 * **These are not all the same kind of thing, and the difference matters.** Two map onto real
 * Chatwoot state and are persisted there:
 *
 *  - `assignmentMode` → each inbox's `enable_auto_assignment`
 *  - `csatOnResolve`  → each inbox's `csat_survey_enabled`
 *
 * The other five — resolution policy, cool-off hours, template attribution, read receipts and
 * websocket mode — are product policies from the spec with **no Chatwoot equivalent**. Chatwoot's
 * account `custom_attributes` cannot hold them either: its controller permits only a fixed set
 * of keys (industry, company_size, timezone, referral_source, user_role, website) and silently
 * drops anything else.
 *
 * So they are kept in `localStorage`: per-browser, not shared between users or devices. That is
 * a real limitation, surfaced by {@link serverBackedKeys} so the UI can say which settings
 * actually persist rather than implying all of them do.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly http = inject(HttpClient);

  private readonly _settings = signal<AccountSettings>(this.restore());
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly settings = this._settings.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();

  /** Which settings are stored in Chatwoot. Everything else is this browser only. */
  readonly serverBackedKeys: readonly (keyof AccountSettings)[] = ['assignmentMode', 'csatOnResolve'];

  constructor() {
    void this.load();
  }

  update(patch: Partial<AccountSettings>): void {
    this._settings.update((current) => ({ ...current, ...patch }));
    this.persist();

    // Only the two Chatwoot-backed values are written through; the rest have nowhere to go.
    const touchesServer = this.serverBackedKeys.some((key) => key in patch);
    if (touchesServer) void this.pushToInboxes(patch);
  }

  /**
   * Reads the server-backed settings back from the inboxes.
   *
   * These are per-inbox in Chatwoot but presented account-wide here, so a value is only shown
   * as on when EVERY inbox agrees. A mixed estate reads as off rather than claiming a uniform
   * setting that is not true.
   */
  async load(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: Record<string, unknown>[] }>(`${environment.api}/inboxes`),
      );
      const inboxes = res?.payload ?? [];
      if (inboxes.length === 0) return;

      const allAutoAssign = inboxes.every((i) => i['enable_auto_assignment'] !== false);
      const allCsat = inboxes.every((i) => i['csat_survey_enabled'] === true);

      this._settings.update((current) => ({
        ...current,
        assignmentMode: allAutoAssign ? 'auto' : 'manual',
        csatOnResolve: allCsat,
      }));
      this.persist();
    } catch {
      // Keep whatever was restored locally; settings are not worth blocking a screen over.
    }
  }

  private async pushToInboxes(patch: Partial<AccountSettings>): Promise<void> {
    this._saving.set(true);
    this._error.set(null);

    const body: Record<string, unknown> = {};
    if (patch.assignmentMode != null) body['enable_auto_assignment'] = patch.assignmentMode === 'auto';
    if (patch.csatOnResolve != null) body['csat_survey_enabled'] = patch.csatOnResolve;

    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: { id: number }[] }>(`${environment.api}/inboxes`),
      );
      const inboxes = res?.payload ?? [];

      // Applied to every inbox, because the UI presents this as one account-wide switch.
      await Promise.all(
        inboxes.map((inbox) =>
          firstValueFrom(this.http.patch<unknown>(`${environment.api}/inboxes/${inbox.id}`, body)),
        ),
      );
    } catch (err) {
      this._error.set(err instanceof Error ? err.message : 'Could not save to the Backend Service');
    } finally {
      this._saving.set(false);
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this._settings()));
    } catch {
      /* private mode or storage disabled: settings simply will not survive a reload */
    }
  }

  private restore(): AccountSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      // Spread over the defaults so a key added in a later release is not missing.
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AccountSettings>) };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }
}
