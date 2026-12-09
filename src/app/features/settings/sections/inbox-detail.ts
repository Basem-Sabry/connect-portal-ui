import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  DAY_NAMES,
  InboxDetail as Detail,
  InboxSettingsService,
  TIMEZONES,
  WorkingHour,
} from '../../../core/services/inbox-settings.service';
import { AccountService } from '../../../core/services/account.service';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { ChannelIcon } from '../../../shared/ui/channel-icon/channel-icon';
import { Modal } from '../../../shared/ui/modal/modal';

type Tab = 'settings' | 'collaborators' | 'hours' | 'configuration' | 'health';

/** How a value reads at a glance. Drives colour only; the text always says the same thing. */
type Tone = 'good' | 'warn' | 'bad' | 'neutral';

interface HealthItem {
  label: string;
  value: string;
  tooltip: string;
  tone: Tone;
  /** Extra line under the value, where Meta's own wording needs explaining. */
  note?: string;
  /** A pill, as Meta's own state words are shown, rather than a plain sentence. */
  badge?: boolean;
  mono?: boolean;
  /** Spans the whole row instead of taking one of the two columns. */
  wide?: boolean;
}

interface HealthSection {
  title: string;
  items: HealthItem[];
}

/**
 * Meta's status vocabulary, graded.
 *
 * Taken from Chatwoot's own colour map rather than invented, so a number that reads as healthy
 * in Chatwoot reads as healthy here. Note `AVAILABLE_WITHOUT_REVIEW` is deliberately neutral
 * and not a warning: it means nobody has looked yet, which is normal for a new number.
 */
const STATUS_TONES: Record<string, Tone> = {
  APPROVED: 'good',
  CONNECTED: 'good',
  VERIFIED: 'good',
  STANDARD: 'good',
  ACTIVE: 'good',
  PENDING_REVIEW: 'warn',
  EXPIRED: 'warn',
  FLAGGED: 'warn',
  AVAILABLE_WITHOUT_REVIEW: 'neutral',
  RESTRICTED: 'bad',
  BANNED: 'bad',
  DISCONNECTED: 'bad',
  REJECTED: 'bad',
  DECLINED: 'bad',
};

const QUALITY_TONES: Record<string, Tone> = { GREEN: 'good', YELLOW: 'warn', RED: 'bad' };
const MODE_TONES: Record<string, Tone> = { LIVE: 'good', SANDBOX: 'neutral' };

/** Meta's tier codes are opaque; these are the figures they stand for. */
const TIER_LABELS: Record<string, string> = {
  TIER_250: '250 customers per 24h',
  TIER_1000: '1K customers per 24h',
  TIER_1K: '1K customers per 24h',
  TIER_2K: '2K customers per 24h',
  TIER_10K: '10K customers per 24h',
  TIER_100K: '100K customers per 24h',
  TIER_UNLIMITED: 'Unlimited customers per 24h',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING_REVIEW: 'Under review',
  AVAILABLE_WITHOUT_REVIEW: 'Not reviewed yet',
  REJECTED: 'Not approved',
  DECLINED: 'Not approved',
  NON_EXISTS: 'Does not exist',
};

/** What an approval state actually means for the name customers see. */
const NAME_STATUS_NOTES: Record<string, string> = {
  APPROVED: 'Approved, so it can appear at the top of WhatsApp chats. A name the recipient saved themselves wins over it.',
  AVAILABLE_WITHOUT_REVIEW: 'Usable without review, but not yet approved by Meta.',
  PENDING_REVIEW: 'Meta is reviewing it. The previous name stays in use until they decide.',
  REJECTED: 'Meta rejected it. Customers see the phone number instead.',
  DECLINED: 'Meta declined it. Customers see the phone number instead.',
  EXPIRED: 'The approval lapsed and needs requesting again.',
};

/** How the agent's name appears to the customer. Chatwoot's two options. */
const SENDER_NAME_TYPES = [
  { value: 'friendly', label: 'Agent name and business name' },
  { value: 'professional', label: 'Business name only' },
];

@Component({
  selector: 'app-inbox-detail',
  imports: [Avatar, ChannelIcon, Modal, NgTemplateOutlet],
  templateUrl: './inbox-detail.html',
  host: { class: 'block' },
})
export class InboxDetail {
  /** The `:id` route param, bound by `withComponentInputBinding()`. */
  readonly id = input.required<string>();

  protected readonly service = inject(InboxSettingsService);
  protected readonly agentsService = inject(AgentsService);
  private readonly inboxesService = inject(InboxesService);
  private readonly router = inject(Router);

  private readonly accountService = inject(AccountService);

  protected readonly DAY_NAMES = DAY_NAMES;
  protected readonly SENDER_NAME_TYPES = SENDER_NAME_TYPES;
  protected readonly TIMEZONES = TIMEZONES;

  protected readonly tab = signal<Tab>('settings');
  protected readonly saved = signal(false);

  protected readonly inbox = this.service.inbox;

  // ---- Settings form ----
  protected readonly name = signal('');
  protected readonly greetingEnabled = signal(false);
  protected readonly greetingMessage = signal('');
  protected readonly enableAutoAssignment = signal(true);
  protected readonly csatSurveyEnabled = signal(false);
  protected readonly allowMessagesAfterResolved = signal(true);
  protected readonly lockToSingleConversation = signal(false);
  protected readonly senderNameType = signal('friendly');
  protected readonly businessName = signal('');

  // ---- Hours form ----
  protected readonly workingHoursEnabled = signal(false);
  protected readonly outOfOfficeMessage = signal('');
  protected readonly timezone = signal('UTC');
  protected readonly hours = signal<WorkingHour[]>([]);

  // ---- Configuration form ----
  protected readonly webhookUrl = signal('');
  protected readonly hmacMandatory = signal(false);

  /**
   * The callback URL to hand to WhatsApp, seeded from the derived one but editable.
   *
   * Editable because the derived URL is only right when the provider can actually reach this
   * service at the address it was configured with. Behind a tunnel, a proxy, or a custom
   * domain that is often not the case, and the real callback has to be typed.
   *
   * Nothing here is saved: Chatwoot has nowhere to put it - no WhatsApp channel column holds a
   * callback - so this composes the value and the Copy button carries it to Meta's console.
   */
  protected readonly manualCallbackUrl = signal('');
  protected readonly callbackCopied = signal(false);

  // ---- Collaborators ----
  protected readonly selectedMemberIds = signal<number[]>([]);

  protected readonly activeAgents = computed(() =>
    this.agentsService.agents().filter((a) => a.status === 'active'),
  );

  /** The time it is right now in the inbox's timezone — the clock Chatwoot actually compares against. */
  protected readonly localNow = computed(() => {
    const zone = this.timezone();
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date());
    } catch {
      return null; // Not a zone the browser recognises; the warning below covers it.
    }
  });

  /**
   * Flags an inbox evaluating its hours in a different zone from the account.
   *
   * This is the quiet failure behind "the out-of-office message never fires": Chatwoot checks
   * open/closed in the INBOX's timezone, which defaults to UTC, so a 9–17 schedule can land
   * hours away from when the team is actually at their desks.
   */
  protected readonly timezoneMismatch = computed(() => {
    const account = this.accountService.account()?.timezone;
    if (!account || !this.timezone()) return null;
    return account !== this.timezone() ? account : null;
  });

  protected readonly channelLabel = computed(() => {
    const type = this.inbox()?.channelType ?? '';
    return CHANNEL_LABELS[type] ?? type.replace('Channel::', '');
  });

  /** Only a WhatsApp inbox has templates, a number and a provider worth showing. */
  protected readonly isWhatsApp = computed(() => this.inbox()?.channelType === 'Channel::Whatsapp');

  /**
   * Whether this inbox can talk to Meta at all.
   *
   * `health` and `register_webhook` are refused for anything but WhatsApp Cloud and Twilio, so
   * a `default` (360dialog) WhatsApp inbox must not be offered either button.
   */
  protected readonly isWhatsAppCloud = computed(
    () => this.isWhatsApp() && this.inbox()?.provider === 'whatsapp_cloud',
  );
  protected readonly isApi = computed(() => this.inbox()?.channelType === 'Channel::Api');
  protected readonly isEmail = computed(() => this.inbox()?.channelType === 'Channel::Email');

  constructor() {
    effect(() => {
      const raw = this.id();
      if (!raw) return;
      void this.service.load(Number(raw));
    });

    // Seed every form from the loaded inbox. Separate from the fetch so a save that returns
    // the updated record re-seeds too, and the forms never drift from the server.
    effect(() => {
      const inbox = this.inbox();
      if (!inbox) return;
      this.seed(inbox);
    });

    effect(() => this.selectedMemberIds.set([...this.service.memberIds()]));
  }

  private seed(inbox: Detail): void {
    this.name.set(inbox.name);
    this.greetingEnabled.set(inbox.greetingEnabled);
    this.greetingMessage.set(inbox.greetingMessage);
    this.enableAutoAssignment.set(inbox.enableAutoAssignment);
    this.csatSurveyEnabled.set(inbox.csatSurveyEnabled);
    this.allowMessagesAfterResolved.set(inbox.allowMessagesAfterResolved);
    this.lockToSingleConversation.set(inbox.lockToSingleConversation);
    this.senderNameType.set(inbox.senderNameType);
    this.businessName.set(inbox.businessName);

    this.workingHoursEnabled.set(inbox.workingHoursEnabled);
    this.outOfOfficeMessage.set(inbox.outOfOfficeMessage);
    this.timezone.set(inbox.timezone);
    this.hours.set(inbox.workingHours.map((h) => ({ ...h })));

    this.webhookUrl.set(inbox.webhookUrl);
    this.hmacMandatory.set(inbox.hmacMandatory);
    this.manualCallbackUrl.set(inbox.callbackWebhookUrl);

    // Account health exists only for WhatsApp Cloud, so moving to an inbox without it would
    // otherwise leave the tab selected, its button gone, and the panel blank.
    if (this.tab() === 'health' && !(inbox.channelType === 'Channel::Whatsapp' && inbox.provider === 'whatsapp_cloud')) {
      this.tab.set('settings');
    }
  }

  back(): void {
    void this.router.navigateByUrl('/settings/inboxes');
  }

  private flashSaved(): void {
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 2500);
  }

  async saveSettings(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox) return;
    const ok = await this.service.save(inbox.id, {
      name: this.name().trim(),
      greetingEnabled: this.greetingEnabled(),
      greetingMessage: this.greetingMessage(),
      enableAutoAssignment: this.enableAutoAssignment(),
      csatSurveyEnabled: this.csatSurveyEnabled(),
      allowMessagesAfterResolved: this.allowMessagesAfterResolved(),
      lockToSingleConversation: this.lockToSingleConversation(),
      senderNameType: this.senderNameType(),
      businessName: this.businessName().trim(),
    });
    if (ok) {
      // The list elsewhere in the app holds its own copy; keep it in step.
      void this.inboxesService.load(true);
      this.flashSaved();
    }
  }

  async saveHours(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox) return;
    const ok = await this.service.saveWorkingHours(
      inbox.id,
      this.hours(),
      this.workingHoursEnabled(),
      this.outOfOfficeMessage().trim(),
      this.timezone(),
    );
    if (ok) this.flashSaved();
  }

  /**
   * Whether the webhook URL is usable, or why it is not.
   *
   * Empty is allowed - that clears it, which is a legitimate way to stop Chatwoot calling out.
   * The scheme check is here because Chatwoot only validates the LENGTH of this column, so a
   * typo like `htp://` saves cleanly and then fails silently on every delivery.
   */
  protected readonly webhookUrlError = computed(() => urlProblem(this.webhookUrl()));

  protected readonly configurationChanged = computed(() => {
    const inbox = this.inbox();
    if (!inbox) return false;
    return this.webhookUrl().trim() !== inbox.webhookUrl || this.hmacMandatory() !== inbox.hmacMandatory;
  });

  async saveConfiguration(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox || this.webhookUrlError()) return;

    const ok = await this.service.saveChannel(inbox.id, {
      webhookUrl: this.webhookUrl().trim(),
      hmacMandatory: this.hmacMandatory(),
    });
    if (ok) this.flashSaved();
  }

  // ---- Account health ----

  /**
   * The health report, grouped as Chatwoot groups it.
   *
   * Every field is shown even when empty, rendered as "Not available": a missing quality rating
   * is itself information, and silently dropping the row would make the report look complete
   * when Meta only answered half of it.
   */
  protected readonly healthSections = computed<HealthSection[]>(() => {
    const health = this.service.health();
    if (!health) return [];

    const phone: HealthItem[] = [
      item('Display phone number', health.displayPhoneNumber, 'Phone number displayed to customers'),
      item('WhatsApp display name', health.verifiedName, 'Display name associated with this phone number on WhatsApp'),
      {
        label: 'Display name status',
        value: statusLabel(health.nameStatus),
        tooltip: 'Whether Meta has reviewed and approved the WhatsApp display name',
        tone: toneFor(STATUS_TONES, health.nameStatus),
        note: NAME_STATUS_NOTES[health.nameStatus],
        badge: true,
        wide: true,
      },
      item('Phone number ID', health.phoneNumberId, 'Meta identifier for this WhatsApp phone number'),
    ];

    // Coexistence is only meaningful when the number really is on both; Chatwoot hides the row
    // otherwise rather than reporting it as inactive.
    if (health.isOnBizApp && health.platformType === 'CLOUD_API') {
      phone.push({
        label: 'Coexistence',
        value: 'Active',
        tooltip: 'This number is connected to both the WhatsApp Business app and Cloud API',
        tone: 'good',
        badge: true,
      });
    }
    if (health.lastOnboardedTime) {
      phone.push(item('Last onboarded', formatDateTime(health.lastOnboardedTime), 'Most recent time Meta onboarded this phone number'));
    }

    return [
      { title: 'Phone number', items: phone },
      {
        title: 'Health and capacity',
        items: [
          {
            label: 'Phone number status',
            value: statusLabel(health.status),
            tooltip: 'Current connection status of this phone number on WhatsApp',
            tone: toneFor(STATUS_TONES, health.status),
            badge: true,
          },
          {
            // Shown as Meta's own word - GREEN, YELLOW, RED - because that is the vocabulary
            // their dashboards and emails use, and translating it would break the match.
            label: 'Quality rating',
            value: health.qualityRating || 'Not available',
            tooltip: 'Quality rating Meta assigns to this phone number based on recent messaging signals',
            tone: toneFor(QUALITY_TONES, health.qualityRating),
            badge: true,
          },
          {
            label: 'Business messaging limit',
            value: health.messagingLimitTier
              ? (TIER_LABELS[health.messagingLimitTier] ?? statusLabel(health.messagingLimitTier))
              : 'Not available',
            tooltip:
              'Unique customers you can message outside the customer service window in a rolling 24 hours',
            tone: 'neutral',
            note: 'This limit is shared by all WhatsApp phone numbers in the business portfolio.',
          },
          {
            label: 'Account mode',
            value: statusLabel(health.accountMode),
            tooltip: 'Current operating mode of this WhatsApp phone number',
            tone: toneFor(MODE_TONES, health.accountMode),
            badge: true,
          },
          {
            label: 'Code verification',
            value: statusLabel(health.codeVerificationStatus),
            tooltip: 'Verification-code status reported by Meta for this phone number',
            tone: toneFor(STATUS_TONES, health.codeVerificationStatus),
            badge: true,
          },
          {
            label: 'Throughput',
            value: statusLabel(health.throughputLevel),
            tooltip: 'Message throughput level assigned to this phone number',
            tone: toneFor(STATUS_TONES, health.throughputLevel),
            badge: true,
          },
        ],
      },
      {
        title: 'Business account',
        items: [
          item('WhatsApp Business Account name', health.businessAccountName, 'Name of the WhatsApp Business Account linked to this phone number'),
          item('WhatsApp Business Account ID', health.businessAccountId, 'Meta identifier for the linked WhatsApp Business Account'),
          item('Business portfolio name', health.businessPortfolioName, 'Name of the Meta business portfolio that owns the WhatsApp Business Account'),
          item('Business portfolio ID', health.businessPortfolioId, 'Meta identifier for the business portfolio that owns the WhatsApp Business Account'),
        ],
      },
    ];
  });

  /**
   * The business profile rows.
   *
   * Rendered even when Meta returns no profile at all: every row then reads "Not available",
   * which is the honest state of a number nobody has filled in yet. Dropping the section would
   * suggest the profile does not apply, when in fact it is empty and ought to be completed.
   */
  protected readonly businessProfileItems = computed<HealthItem[]>(() => {
    const profile = this.service.health()?.businessProfile;
    return [
      { ...item('Description', profile?.description ?? '', 'Description shown to customers in the WhatsApp business profile'), wide: true },
      item('Address', profile?.address ?? '', 'Business address shown in the WhatsApp business profile'),
      item('Email', profile?.email ?? '', 'Contact email shown in the WhatsApp business profile'),
      { ...item('Websites', (profile?.websites ?? []).join(', '), 'Website links shown in the WhatsApp business profile'), wide: true },
    ];
  });

  /** The name card at the top of the profile, as the customer would see the business. */
  protected readonly profileName = computed(() => {
    const health = this.service.health();
    return health?.verifiedName || health?.displayPhoneNumber || 'Not available';
  });

  protected readonly profileInitials = computed(() =>
    this.profileName()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('') || '?',
  );

  /**
   * Deep link into Meta's WhatsApp manager for this exact number.
   *
   * Both ids are needed to land on the right page; with either missing the link falls back to
   * the Business Manager home rather than building a URL that 404s.
   */
  protected readonly metaManagerUrl = computed(() => {
    const health = this.service.health();
    if (!health?.businessPortfolioId || !health.businessAccountId) return 'https://business.facebook.com/';
    const url = new URL('https://business.facebook.com/latest/whatsapp_manager/phone_numbers/');
    url.searchParams.set('business_id', health.businessPortfolioId);
    url.searchParams.set('asset_id', health.businessAccountId);
    return url.toString();
  });

  /**
   * The webhook banner on this tab.
   *
   * Graded against the URL the Configuration tab is targeting rather than against the derived
   * one, so the two tabs never disagree: a deliberate hand-entered callback reads as configured
   * here instead of being reported as a mismatch.
   */
  protected readonly webhookCard = computed<{ tone: Tone; label: string } | null>(() => {
    switch (this.callbackComparison()) {
      case 'missing':
        return { tone: 'warn', label: 'Webhook not configured' };
      case 'differs':
        return { tone: 'warn', label: 'Webhook URL mismatch' };
      case 'match':
        return { tone: 'good', label: 'Webhook configured successfully' };
      default:
        return null;
    }
  });

  protected readonly registeredCopied = signal(false);

  async copyRegisteredUrl(): Promise<void> {
    const url = this.webhookHealth()?.registeredUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.registeredCopied.set(true);
      setTimeout(() => this.registeredCopied.set(false), 2000);
    } catch {
      // Refused clipboard access; the URL is on screen and selectable.
    }
  }

  protected readonly healthCheckedAt = computed(() => {
    const at = this.service.health()?.checkedAt;
    return at ? formatDateTime(at) : null;
  });

  /** A single headline, so the state of the number is readable without scanning every row. */
  protected readonly healthHeadline = computed<{ tone: Tone; text: string } | null>(() => {
    const health = this.service.health();
    if (!health) return null;

    const statusTone = toneFor(STATUS_TONES, health.status);
    const qualityTone = toneFor(QUALITY_TONES, health.qualityRating);
    if (statusTone === 'bad') return { tone: 'bad', text: `This number is ${statusLabel(health.status).toLowerCase()} — it cannot send or receive.` };
    if (qualityTone === 'bad') return { tone: 'bad', text: 'Quality is rated red. Messaging limits may be cut and the number can be restricted.' };
    if (statusTone === 'warn' || qualityTone === 'warn') return { tone: 'warn', text: 'Meta has flagged something on this number. Check the ratings below.' };
    if (statusTone === 'good') return { tone: 'good', text: 'This number is connected and in good standing.' };
    return null;
  });

  // ---- Provider credentials ---------------------------------------------------------------

  /**
   * The provider_config keys worth showing, in the order they are needed.
   *
   * `secret: true` means masked until asked for. The two ids are not secret - they appear in
   * Meta's own console and in every Graph API URL - but `api_key` is a live access token and
   * `webhook_verify_token` is the string Meta echoes back during the callback handshake, so
   * both would be worth stealing from a shoulder-surfed screen share.
   */
  protected readonly PROVIDER_FIELDS: { key: string; label: string; hint: string; secret: boolean }[] = [
    { key: 'phone_number_id', label: 'Phone number ID', hint: "Meta's id for this number; used in every send.", secret: false },
    { key: 'business_account_id', label: 'Business account ID', hint: 'The WABA this number belongs to.', secret: false },
    { key: 'webhook_verify_token', label: 'Webhook verify token', hint: 'Paste this alongside the callback URL in the WhatsApp console.', secret: true },
    { key: 'api_key', label: 'API key', hint: 'The access token this inbox sends and reads with.', secret: true },
  ];

  protected readonly revealedKeys = signal<string[]>([]);
  protected readonly copiedKey = signal<string | null>(null);

  protected providerValue(key: string): string {
    return this.inbox()?.providerConfig[key] ?? '';
  }

  protected isRevealed(key: string): boolean {
    return this.revealedKeys().includes(key);
  }

  toggleReveal(key: string): void {
    this.revealedKeys.update((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  }

  async copyProviderValue(key: string): Promise<void> {
    const value = this.providerValue(key);
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      this.copiedKey.set(key);
      setTimeout(() => this.copiedKey.set(null), 2000);
    } catch {
      // Clipboard refused; revealing it is the fallback so the value can still be taken.
      if (!this.isRevealed(key)) this.toggleReveal(key);
    }
  }

  /**
   * Keys present on the channel that this screen does not name.
   *
   * Shown as a plain list because `provider_config` is free-form: `source` and
   * `verification_pin` turn up on some inboxes, and silently hiding them would make this look
   * like the whole picture when it is not.
   */
  protected readonly extraProviderKeys = computed(() => {
    const known = new Set(this.PROVIDER_FIELDS.map((field) => field.key));
    return Object.keys(this.inbox()?.providerConfig ?? {}).filter((key) => !known.has(key));
  });

  protected readonly manualCallbackError = computed(() => urlProblem(this.manualCallbackUrl()));

  /**
   * The URL the Backend Service derives for this inbox.
   *
   * A health check reads it fresh, so that wins over the inbox's copy, which dates from page
   * load and goes stale as soon as the public address moves.
   */
  protected readonly derivedCallbackUrl = computed(
    () => this.service.health()?.webhook.expectedUrl || this.inbox()?.callbackWebhookUrl || '',
  );

  /** True once the field no longer matches that default. */
  protected readonly callbackEdited = computed(
    () => this.manualCallbackUrl().trim() !== this.derivedCallbackUrl(),
  );

  /**
   * How the provider's registered callback compares with the one being targeted here.
   *
   * Compared against the FIELD rather than the derived URL, because once the field has been
   * edited the derived URL is no longer what this inbox is meant to be using - checking against
   * it would report a mismatch for a deliberate override, every time.
   */
  /**
   * The webhook slice on its own.
   *
   * Exposed as a computed rather than reached through `service.health()?.webhook` in the
   * template: an `@if (... ; as x)` alias does not narrow through optional chaining, so `x`
   * comes out typed as the whole health object.
   */
  protected readonly webhookHealth = computed(() => this.service.health()?.webhook ?? null);

  protected readonly callbackComparison = computed(() => {
    const webhook = this.webhookHealth();
    if (!webhook) return null;
    if (!webhook.configured) return 'missing' as const;
    return webhook.registeredUrl === this.manualCallbackUrl().trim() ? ('match' as const) : ('differs' as const);
  });

  /**
   * Back to the derived URL - preferring the one a health check just read, since the inbox's
   * copy dates from page load and the public address may have moved since.
   */
  resetCallback(): void {
    this.manualCallbackUrl.set(this.derivedCallbackUrl());
  }

  async copyCallback(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.manualCallbackUrl().trim());
      this.callbackCopied.set(true);
      setTimeout(() => this.callbackCopied.set(false), 2000);
    } catch {
      // Clipboard access can be refused; the value is on screen and selectable either way.
    }
  }

  /** On demand, not on load: each call is a live round trip to Meta. */
  async checkCallback(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox) return;
    await this.service.loadHealth(inbox.id);
  }

  /**
   * Register the derived callback URL with Meta for this inbox.
   *
   * Confirmed first because it writes to the provider's configuration, not ours: it changes
   * where WhatsApp delivers for this phone number, and a wrong URL stops inbound messages
   * arriving at all.
   */
  async confirmReregister(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox) return;
    const ok = await this.service.registerWebhook(inbox.id);
    this.reregisterOpen.set(false);
    if (ok) this.flashSaved();
  }

  protected readonly reregisterOpen = signal(false);

  async saveMembers(): Promise<void> {
    const inbox = this.inbox();
    if (!inbox) return;
    const ok = await this.service.setMembers(inbox.id, this.selectedMemberIds());
    if (ok) {
      void this.agentsService.load(true);
      this.flashSaved();
    }
  }

  // ---- Hours editing ----

  updateDay(day: number, patch: Partial<WorkingHour>): void {
    this.hours.update((list) => list.map((h) => (h.dayOfWeek === day ? { ...h, ...patch } : h)));
  }

  /** `09:00` from the two numeric fields Chatwoot stores. */
  timeValue(hour: number, minutes: number): string {
    return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  onTimeChange(day: number, which: 'open' | 'close', value: string): void {
    const [h, m] = value.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return;
    this.updateDay(day, which === 'open' ? { openHour: h, openMinutes: m } : { closeHour: h, closeMinutes: m });
  }

  /** Copies Monday's hours to the rest of the working week — the common case, done once. */
  applyMondayToWeekdays(): void {
    const monday = this.hours().find((h) => h.dayOfWeek === 1);
    if (!monday) return;
    this.hours.update((list) =>
      list.map((h) =>
        h.dayOfWeek >= 2 && h.dayOfWeek <= 5
          ? { ...h, closedAllDay: monday.closedAllDay, openAllDay: monday.openAllDay,
              openHour: monday.openHour, openMinutes: monday.openMinutes,
              closeHour: monday.closeHour, closeMinutes: monday.closeMinutes }
          : h,
      ),
    );
  }

  // ---- Collaborators ----

  isMember(agentId: number): boolean {
    return this.selectedMemberIds().includes(agentId);
  }

  toggleMember(agentId: number): void {
    this.selectedMemberIds.update((ids) =>
      ids.includes(agentId) ? ids.filter((id) => id !== agentId) : [...ids, agentId],
    );
  }
}

/**
 * Why a URL cannot be used, or null when it can. Empty is allowed - it means "not set".
 *
 * The scheme is checked explicitly because neither Chatwoot nor Meta rejects a typo like
 * `htp://`: it is stored, and then every delivery fails silently against an address nothing
 * will ever answer.
 */
const urlProblem = (raw: string): string | null => {
  const value = raw.trim();
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'Enter a full URL, including http:// or https://.';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only http:// and https:// can be called.';
  }
  return null;
};

/** A plain row. Empty values become "Not available" rather than vanishing. */
const item = (
  label: string,
  value: string,
  tooltip: string,
  extra: { mono?: boolean } = {},
): HealthItem => ({
  label,
  value: value || 'Not available',
  tooltip,
  tone: 'neutral',
  mono: extra.mono,
});

/**
 * Meta's SHOUTING_SNAKE codes made readable.
 *
 * A few are renamed rather than title-cased, because the literal word misleads: `REJECTED` and
 * `DECLINED` both become "Not approved", and `AVAILABLE_WITHOUT_REVIEW` becomes "Not reviewed
 * yet" rather than something that sounds like a failure.
 */
const statusLabel = (raw: string): string => {
  if (!raw) return 'Not available';
  const mapped = STATUS_LABELS[raw];
  if (mapped) return mapped;
  return raw
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

/** Unknown codes read as neutral: Meta adds values, and a new one is not evidence of a fault. */
const toneFor = (map: Record<string, Tone>, raw: string): Tone => map[raw] ?? 'neutral';

const formatDateTime = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const CHANNEL_LABELS: Record<string, string> = {
  'Channel::Whatsapp': 'WhatsApp',
  'Channel::Email': 'Email',
  'Channel::Api': 'API',
  'Channel::WebWidget': 'Live chat',
  'Channel::Sms': 'SMS',
  'Channel::TwilioSms': 'SMS',
};
