import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

/** One day's opening hours. `dayOfWeek` is 0 = Sunday, matching Chatwoot. */
export interface WorkingHour {
  dayOfWeek: number;
  closedAllDay: boolean;
  openAllDay: boolean;
  openHour: number;
  openMinutes: number;
  closeHour: number;
  closeMinutes: number;
}

/** Everything the per-inbox settings screen reads and writes. */
export interface InboxDetail {
  id: number;
  name: string;
  channelType: string;

  greetingEnabled: boolean;
  greetingMessage: string;
  enableAutoAssignment: boolean;
  csatSurveyEnabled: boolean;
  allowMessagesAfterResolved: boolean;
  lockToSingleConversation: boolean;
  senderNameType: string;
  businessName: string;

  workingHoursEnabled: boolean;
  outOfOfficeMessage: string;
  timezone: string;
  workingHours: WorkingHour[];

  // Channel credentials are read-only here: changing a phone number, provider or API key means
  // re-validating against the provider on save, which belongs in its own channel form.
  phoneNumber: string;
  provider: string;
  inboxIdentifier: string;
  websiteUrl: string;
  email: string;

  /**
   * Where Chatwoot POSTs an agent's outgoing message, on an API inbox only.
   *
   * Editable, unlike {@link callbackWebhookUrl} - it is a plain column on `channel_api`, and
   * `Channel::Api::EDITABLE_ATTRS` lists it.
   */
  webhookUrl: string;

  /** Also editable, on API and web-widget channels. */
  hmacMandatory: boolean;

  /**
   * The WhatsApp channel's `provider_config`, flattened to strings.
   *
   * Only present on a WhatsApp inbox, and only for an administrator - the serialiser emits it
   * behind `Current.account_user&.administrator?`, so a non-admin sees an empty map rather than
   * a redacted one. Two of its keys are live secrets (`api_key` is a Meta access token,
   * `webhook_verify_token` is the shared secret Meta echoes back), which is why the screen
   * masks them instead of printing them.
   */
  providerConfig: Record<string, string>;

  /**
   * The URL a provider should call to reach THIS inbox. Read-only, and not a stored value at
   * all: Chatwoot builds it from the FRONTEND_URL environment variable every time it is asked
   * (`Inbox#callback_webhook_url`). No channel exposes it for writing, so the only way to
   * change it is to change FRONTEND_URL and restart - which moves every inbox at once.
   */
  callbackWebhookUrl: string;
}

/**
 * Channel-level edits, which travel nested under `channel` rather than at the top level.
 *
 * Each field is permitted only for the channels whose `EDITABLE_ATTRS` list it; sending
 * `webhook_url` for a WhatsApp inbox is silently dropped, not rejected, so the screen offers
 * it only where it applies.
 */
export interface InboxChannelPatch {
  webhookUrl?: string;
  hmacMandatory?: boolean;
}

/**
 * What the provider has on file for a WhatsApp inbox's callback, versus what it should be.
 *
 * `registeredUrl` is read back from Meta live; `expectedUrl` is what the Backend Service derives
 * from its own public address. They drift apart whenever that address changes - which is every
 * time a tunnel is replaced - and nothing warns you, because the inbox screen keeps showing the
 * expected URL as though it were in force.
 */
/** The business profile customers see in WhatsApp. Absent when Meta declines to return it. */
export interface WhatsAppBusinessProfile {
  about: string;
  description: string;
  address: string;
  email: string;
  vertical: string;
  websites: string[];
  profilePictureUrl: string;
}

/**
 * Everything the provider reports about a WhatsApp number, in one check.
 *
 * Assembled by Chatwoot from three Graph API calls - the phone number, the business account and
 * the business profile - so a partial result is normal: if the profile call fails the rest
 * still arrives, and fields simply come back empty.
 */
export interface WhatsAppHealth {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  nameStatus: string;
  lastOnboardedTime: string;
  /** True when the number is live on both the WhatsApp Business app and Cloud API. */
  isOnBizApp: boolean;
  platformType: string;

  status: string;
  qualityRating: string;
  messagingLimitTier: string;
  accountMode: string;
  codeVerificationStatus: string;
  throughputLevel: string;

  businessAccountId: string;
  businessAccountName: string;
  businessPortfolioId: string;
  businessPortfolioName: string;

  businessProfile: WhatsAppBusinessProfile | null;
  checkedAt: string;

  webhook: WhatsAppWebhookHealth;
}

export interface WhatsAppWebhookHealth {
  registeredUrl: string;
  /**
   * The Backend Service's own derivation, read fresh with this check.
   *
   * Worth having separately from the inbox's copy: that one is from whenever the screen loaded,
   * and the public address can change underneath it, so after a tunnel is replaced the two
   * disagree and this is the current one.
   */
  expectedUrl: string;
  configured: boolean;
}

export interface InboxSettingsPatch {
  name?: string;
  greetingEnabled?: boolean;
  greetingMessage?: string;
  enableAutoAssignment?: boolean;
  csatSurveyEnabled?: boolean;
  allowMessagesAfterResolved?: boolean;
  lockToSingleConversation?: boolean;
  senderNameType?: string;
  businessName?: string;
  workingHoursEnabled?: boolean;
  outOfOfficeMessage?: string;
  timezone?: string;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Timezones offered for business hours.
 *
 * A free-text field here is a trap: Chatwoot evaluates open/closed with
 * `Time.zone.now.in_time_zone(inbox.timezone)`, so an inbox left on the default `UTC` applies
 * a 9–17 schedule in UTC. For an account in Africa/Cairo that is 12:00–20:00 local, and the
 * out-of-office reply then fires at times nobody expects. Offering a list - and flagging a
 * mismatch with the account's own timezone - is what stops that happening silently.
 */
export const TIMEZONES = [
  'UTC',
  'Africa/Cairo',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Istanbul',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Australia/Sydney',
];

/**
 * One inbox's settings, collaborators and opening hours.
 *
 * Three contract details that differ from the rest of this API:
 *
 *  - Inbox writes are **flat**, not nested. `InboxesController#permitted_params` does
 *    `params.permit(*inbox_attributes, channel: [...])`, so unlike teams, labels and webhooks
 *    there is no `inbox:` wrapper. Adding one silently updates nothing.
 *  - `working_hours` is sent as a **sibling** of the inbox attributes in the same PATCH, as an
 *    array of all seven days. Chatwoot updates each day by `day_of_week`, so a partial array
 *    leaves the missing days untouched rather than clearing them.
 *  - Collaborators are set with **PATCH /inbox_members** carrying `{inbox_id, user_ids}`, which
 *    diffs against the current list and both adds and removes. POST only adds.
 */
@Injectable({ providedIn: 'root' })
export class InboxSettingsService {
  private readonly http = inject(HttpClient);

  private readonly _inbox = signal<InboxDetail | null>(null);
  private readonly _memberIds = signal<number[]>([]);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  private readonly _health = signal<WhatsAppHealth | null>(null);
  private readonly _healthLoading = signal(false);
  private readonly _healthError = signal<string | null>(null);
  private readonly _registering = signal(false);

  readonly inbox = this._inbox.asReadonly();
  readonly memberIds = this._memberIds.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();

  readonly health = this._health.asReadonly();
  readonly healthLoading = this._healthLoading.asReadonly();
  readonly healthError = this._healthError.asReadonly();
  readonly registering = this._registering.asReadonly();

  async load(id: number): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    this._inbox.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>>(`${environment.api}/inboxes/${id}`),
      );
      this._inbox.set(toDetail(res ?? {}));
      // Cleared rather than kept: it belongs to the inbox just navigated away from.
      this._health.set(null);
      this._healthError.set(null);
      await this.loadMembers(id);
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  async loadMembers(inboxId: number): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload?: { id: number }[] }>(`${environment.api}/inbox_members/${inboxId}`),
      );
      this._memberIds.set((res?.payload ?? []).map((m) => Number(m.id)).filter(Boolean));
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    }
  }

  async save(id: number, patch: InboxSettingsPatch): Promise<boolean> {
    const body: Record<string, unknown> = {};
    const set = (key: string, value: unknown) => {
      if (value !== undefined) body[key] = value;
    };

    set('name', patch.name);
    set('greeting_enabled', patch.greetingEnabled);
    set('greeting_message', patch.greetingMessage);
    set('enable_auto_assignment', patch.enableAutoAssignment);
    set('csat_survey_enabled', patch.csatSurveyEnabled);
    set('allow_messages_after_resolved', patch.allowMessagesAfterResolved);
    set('lock_to_single_conversation', patch.lockToSingleConversation);
    set('sender_name_type', patch.senderNameType);
    set('business_name', patch.businessName);
    set('working_hours_enabled', patch.workingHoursEnabled);
    set('out_of_office_message', patch.outOfOfficeMessage);
    set('timezone', patch.timezone);

    return this.patch(id, body);
  }

  /** All seven days in one PATCH; see the class comment on why partial arrays are a trap. */
  async saveWorkingHours(id: number, hours: WorkingHour[], enabled: boolean, outOfOffice: string, timezone: string): Promise<boolean> {
    return this.patch(id, {
      working_hours_enabled: enabled,
      out_of_office_message: outOfOffice,
      timezone,
      working_hours: hours.map((h) => ({
        day_of_week: h.dayOfWeek,
        closed_all_day: h.closedAllDay,
        open_all_day: h.openAllDay,
        open_hour: h.openAllDay || h.closedAllDay ? null : h.openHour,
        open_minutes: h.openAllDay || h.closedAllDay ? null : h.openMinutes,
        close_hour: h.openAllDay || h.closedAllDay ? null : h.closeHour,
        close_minutes: h.openAllDay || h.closedAllDay ? null : h.closeMinutes,
      })),
    });
  }

  /**
   * Channel-level save.
   *
   * The body nests under `channel`, which is also the only thing that makes Chatwoot touch the
   * channel at all: `channel_update_required?` checks whether that key is present, so a flat
   * `webhook_url` updates nothing and still returns 200.
   *
   * An empty string is sent deliberately rather than skipped - that is how a webhook URL is
   * cleared, and treating it as "no change" would make the field impossible to empty.
   */
  async saveChannel(id: number, patch: InboxChannelPatch): Promise<boolean> {
    const channel: Record<string, unknown> = {};
    if (patch.webhookUrl !== undefined) channel['webhook_url'] = patch.webhookUrl;
    if (patch.hmacMandatory !== undefined) channel['hmac_mandatory'] = patch.hmacMandatory;
    if (Object.keys(channel).length === 0) return true;

    return this.patch(id, { channel });
  }

  /**
   * Ask the provider what callback it currently has for this inbox.
   *
   * This reaches out to Meta's Graph API on every call, so it is loaded on demand rather than
   * with the inbox. It fails for an inbox whose credentials are placeholders, which is a real
   * answer about that inbox and is surfaced rather than swallowed.
   */
  async loadHealth(id: number): Promise<void> {
    this._healthLoading.set(true);
    this._healthError.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>>(`${environment.api}/inboxes/${id}/health`),
      );
      // A 200 can still carry an error object instead of health data.
      const failure = (res ?? {})['error'] as { message?: unknown } | undefined;
      if (failure) {
        this._health.set(null);
        this._healthError.set(str(failure.message) || 'The provider did not return health data.');
        return;
      }
      this._health.set(toHealth(res ?? {}));
    } catch (err) {
      this._healthError.set(ApiError.from(err).detail);
    } finally {
      this._healthLoading.set(false);
    }
  }

  /**
   * Push the expected callback URL to the provider.
   *
   * There is no per-inbox URL to type: the Backend Service derives it, and this registers that
   * derived value with Meta for this inbox's phone number, using the inbox's own verify token.
   * Health is reloaded afterwards so the screen reflects what the provider now actually holds
   * rather than what was requested.
   */
  async registerWebhook(id: number): Promise<boolean> {
    this._registering.set(true);
    this._healthError.set(null);
    try {
      await firstValueFrom(this.http.post<unknown>(`${environment.api}/inboxes/${id}/register_webhook`, {}));
      await this.loadHealth(id);
      return true;
    } catch (err) {
      this._healthError.set(ApiError.from(err).detail);
      return false;
    } finally {
      this._registering.set(false);
    }
  }

  async setMembers(inboxId: number, userIds: number[]): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await firstValueFrom(
        this.http.patch<unknown>(`${environment.api}/inbox_members`, {
          inbox_id: inboxId,
          user_ids: userIds,
        }),
      );
      await this.loadMembers(inboxId);
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    } finally {
      this._saving.set(false);
    }
  }

  private async patch(id: number, body: Record<string, unknown>): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.patch<Record<string, unknown>>(`${environment.api}/inboxes/${id}`, body),
      );
      // Refreshed from the response so normalisation by Chatwoot is reflected immediately.
      if (res) this._inbox.set(toDetail(res));
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    } finally {
      this._saving.set(false);
    }
  }
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const num = (v: unknown): number => (v == null ? 0 : Number(v));

const toWorkingHour = (raw: unknown, fallbackDay: number): WorkingHour => {
  const d = (raw ?? {}) as Record<string, unknown>;
  return {
    dayOfWeek: d['day_of_week'] == null ? fallbackDay : num(d['day_of_week']),
    closedAllDay: d['closed_all_day'] === true,
    openAllDay: d['open_all_day'] === true,
    openHour: d['open_hour'] == null ? 9 : num(d['open_hour']),
    openMinutes: d['open_minutes'] == null ? 0 : num(d['open_minutes']),
    closeHour: d['close_hour'] == null ? 17 : num(d['close_hour']),
    closeMinutes: d['close_minutes'] == null ? 0 : num(d['close_minutes']),
  };
};

/**
 * Which of the three possible webhook slots Meta reports is the one in force.
 *
 * The precedence is Chatwoot's own - phone number, then WABA, then application - because Meta
 * can hold a callback at any of those levels and the most specific one wins.
 */
const toWebhookHealth = (raw: Record<string, unknown>): WhatsAppWebhookHealth => {
  const config = (raw['webhook_configuration'] ?? {}) as Record<string, unknown>;
  const registered =
    str(config['phone_number']) || str(config['whatsapp_business_account']) || str(config['application']);
  const expected = str(raw['expected_webhook_url']);

  // Whether it MATCHES is deliberately not decided here: the URL this inbox should be using is
  // whatever the screen is targeting, which may be a hand-entered override rather than the
  // derived one. Comparing here would make a deliberate override look like a fault.
  return {
    registeredUrl: registered,
    expectedUrl: expected,
    configured: registered !== '',
  };
};

/**
 * Flatten an arbitrary object to string values.
 *
 * Nested values are JSON-encoded rather than dropped: `provider_config` is free-form, and a key
 * this app does not model should still be visible to the admin looking at it.
 */
const toStringMap = (raw: unknown): Record<string, string> => {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === null || value === undefined) continue;
    out[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  return out;
};

const toBusinessProfile = (raw: unknown): WhatsAppBusinessProfile | null => {
  if (!raw || typeof raw !== 'object') return null;
  const profile = raw as Record<string, unknown>;
  return {
    about: str(profile['about']),
    description: str(profile['description']),
    address: str(profile['address']),
    email: str(profile['email']),
    vertical: str(profile['vertical']),
    websites: Array.isArray(profile['websites']) ? (profile['websites'] as unknown[]).map(String) : [],
    profilePictureUrl: str(profile['profile_picture_url']),
  };
};

const toHealth = (raw: Record<string, unknown>): WhatsAppHealth => ({
  phoneNumberId: str(raw['id']),
  displayPhoneNumber: str(raw['display_phone_number']),
  verifiedName: str(raw['verified_name']),
  nameStatus: str(raw['name_status']),
  lastOnboardedTime: str(raw['last_onboarded_time']),
  isOnBizApp: raw['is_on_biz_app'] === true,
  platformType: str(raw['platform_type']),

  status: str(raw['status']),
  qualityRating: str(raw['quality_rating']),
  messagingLimitTier: str(raw['messaging_limit_tier']),
  accountMode: str(raw['account_mode']),
  codeVerificationStatus: str(raw['code_verification_status']),
  throughputLevel: str(raw['throughput_level']),

  businessAccountId: str(raw['business_account_id']),
  businessAccountName: str(raw['business_account_name']),
  businessPortfolioId: str(raw['business_portfolio_id']),
  businessPortfolioName: str(raw['business_portfolio_name']),

  businessProfile: toBusinessProfile(raw['business_profile']),
  checkedAt: str(raw['health_checked_at']),

  webhook: toWebhookHealth(raw),
});

const toDetail = (raw: Record<string, unknown>): InboxDetail => {
  const rawHours = Array.isArray(raw['working_hours']) ? raw['working_hours'] : [];
  // Always seven days, in order, so the editor never has gaps even on an inbox that has
  // never had hours configured.
  const hours = Array.from({ length: 7 }, (_, day) => {
    const match = rawHours.find((h) => Number((h as Record<string, unknown>)['day_of_week']) === day);
    return toWorkingHour(match, day);
  });

  return {
    id: num(raw['id']),
    name: str(raw['name']),
    channelType: str(raw['channel_type']),

    greetingEnabled: raw['greeting_enabled'] === true,
    greetingMessage: str(raw['greeting_message']),
    enableAutoAssignment: raw['enable_auto_assignment'] !== false,
    csatSurveyEnabled: raw['csat_survey_enabled'] === true,
    allowMessagesAfterResolved: raw['allow_messages_after_resolved'] !== false,
    lockToSingleConversation: raw['lock_to_single_conversation'] === true,
    senderNameType: str(raw['sender_name_type']) || 'friendly',
    businessName: str(raw['business_name']),

    workingHoursEnabled: raw['working_hours_enabled'] === true,
    outOfOfficeMessage: str(raw['out_of_office_message']),
    timezone: str(raw['timezone']) || 'UTC',
    workingHours: hours,

    phoneNumber: str(raw['phone_number']),
    provider: str(raw['provider']),
    inboxIdentifier: str(raw['inbox_identifier']),
    websiteUrl: str(raw['website_url']),
    email: str(raw['email']),

    providerConfig: toStringMap(raw['provider_config']),

    // Only present for an API inbox; the serialiser emits it behind `if resource.api?`.
    webhookUrl: str(raw['webhook_url']),
    hmacMandatory: raw['hmac_mandatory'] === true,
    callbackWebhookUrl: str(raw['callback_webhook_url']),
  };
};
