import { environment } from '@env/environment';
import { Agent, AgentPresence, AgentRole } from '../models/agent.model';
import { Contact, ContactInbox } from '../models/contact.model';
import { Conversation, ConversationStatus } from '../models/conversation.model';
import { WhatsAppInbox } from '../models/inbox.model';
import {
  AttachmentKind,
  ConversationMessage,
  MessageAttachment,
  MessageDeliveryStatus,
  MessageDirection,
} from '../models/message.model';

/**
 * Converts Chatwoot payloads (proxied by the gateway) into this app's own models.
 *
 * The two shapes differ in ways that are easy to get wrong, so every conversion is done here
 * rather than inline in services:
 *
 *  - Chatwoot sends timestamps as **epoch seconds**; these models use ISO strings. The default
 *    JavaScript reading of a bare number is milliseconds, which lands in 1970.
 *  - `message_type` is an **integer** in REST payloads (0 incoming, 1 outgoing, 2 activity,
 *    3 template), not the string this app's `direction` uses.
 *  - A conversation's `id` in Chatwoot is its **display id**, scoped per account. It is the only
 *    id Chatwoot's conversation routes accept, so it is what we store.
 */

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw => (typeof v === 'object' && v !== null ? (v as Raw) : {});
const num = (v: unknown, fallback = 0): number => (v == null || v === '' ? fallback : Number(v));
const str = (v: unknown, fallback = ''): string => (v == null ? fallback : String(v));
const nullableStr = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

/** Chatwoot epoch SECONDS (or an ISO string on account/inbox payloads) to an ISO string. */
export const toIso = (v: unknown): string => {
  if (v == null || v === '') return new Date(0).toISOString();
  if (typeof v === 'number') return new Date(v * 1000).toISOString();
  const text = String(v);
  if (/^\d+(\.\d+)?$/.test(text)) return new Date(Number(text) * 1000).toISOString();
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
};

const PALETTE = ['#2b7fe8', '#d97706', '#9333ea', '#dc2626', '#0d9488', '#157e67', '#64748b', '#be185d'];

export const avatarColorFor = (id: number): string => PALETTE[Math.abs(id) % PALETTE.length];

export const initialsFor = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';

/**
 * Chatwoot has only two roles, `agent` and `administrator`. This app models three, with
 * `inbox-supervisor` having no Chatwoot equivalent — so it is never produced here. Mapping it
 * onto administrator would silently grant admin rights; leaving it unused is the honest choice.
 */
export const mapAgent = (raw: unknown): Agent => {
  const d = asRecord(raw);
  const id = num(d['id']);
  const name = str(d['name'], str(d['available_name']));
  const role: AgentRole = d['role'] === 'administrator' ? 'inbox-admin' : 'inbox-agent';

  return {
    id,
    chatwootUserId: id,
    name,
    email: str(d['email']),
    role,
    // Inbox membership is a separate endpoint; services fill this in when they have it.
    inboxIds: [],
    // `confirmed: false` means the invitation was never accepted, so the agent cannot sign in.
    status: d['confirmed'] === false ? 'pending' : 'active',
    presence: (str(d['availability_status'], 'offline') as AgentPresence),
    avatarColor: avatarColorFor(id),
    initials: initialsFor(name),
    // Chatwoot's /agents payload carries no created_at. Empty is honest; rendering the epoch
    // would show every agent as created on 1 Jan 1970, which reads as real data and is not.
    createdAt: d['created_at'] != null ? toIso(d['created_at']) : '',
  };
};

export const mapInbox = (raw: unknown): WhatsAppInbox => {
  const d = asRecord(raw);
  return {
    id: num(d['id']),
    name: str(d['name']),
    phoneNumber: str(d['phone_number']),
    inboxIdentifier: str(d['inbox_identifier']),
    enableAutoAssignment: d['enable_auto_assignment'] !== false,
    callbackWebhookUrl: str(d['webhook_url'] ?? d['callback_webhook_url']),
    csatOnResolve: d['csat_survey_enabled'] === true,
    createdAt: toIso(d['created_at']),
    channelType: str(d['channel_type']),
  };
};

/** Blank rather than the epoch when Chatwoot sent nothing; the epoch reads as real data. */
const optionalIso = (v: unknown): string => (v == null || v === '' ? '' : toIso(v));

const mapContactInbox = (raw: unknown): ContactInbox => {
  const d = asRecord(raw);
  const inbox = asRecord(d['inbox']);
  return {
    inboxId: num(inbox['id']),
    inboxName: str(inbox['name']),
    channelType: str(inbox['channel_type']),
    // The id the channel itself uses for this person - a phone number on WhatsApp, an opaque
    // token elsewhere. Worth surfacing: it is what you match against when a send fails.
    sourceId: str(d['source_id']),
  };
};

export const mapContact = (raw: unknown): Contact => {
  const d = asRecord(raw);
  const id = num(d['id']);
  const name = str(d['name'], 'Unknown contact');
  const additional = asRecord(d['additional_attributes']);
  const inboxes = Array.isArray(d['contact_inboxes']) ? d['contact_inboxes'] : [];

  return {
    id,
    name,
    // `identifier` is the caller's own id; fall back to the phone number, which WhatsApp uses.
    identifier: str(d['identifier'], str(d['phone_number'])),
    phoneNumber: nullableStr(d['phone_number']),
    avatarColor: avatarColorFor(id),
    initials: initialsFor(name),

    email: nullableStr(d['email']),
    thumbnail: str(d['thumbnail']),
    blocked: d['blocked'] === true,
    availabilityStatus: str(d['availability_status'], 'offline'),
    lastActivityAt: optionalIso(d['last_activity_at']),
    createdAt: optionalIso(d['created_at']),

    company: str(additional['company_name']),
    city: str(additional['city']),
    country: str(additional['country']),
    description: str(additional['description']),
    // Chatwoot seeds every platform with an empty string, so the blanks are dropped here
    // rather than rendering eight empty rows under "Social".
    socialProfiles: Object.fromEntries(
      Object.entries(asRecord(additional['social_profiles']))
        .filter(([, value]) => typeof value === 'string' && value.trim() !== '')
        .map(([key, value]) => [key, String(value)]),
    ),
    customAttributes: asRecord(d['custom_attributes']),
    additionalAttributes: additional,

    contactInboxes: inboxes.map(mapContactInbox),
  };
};

/** Chatwoot's integer message_type onto this app's string direction. */
const DIRECTIONS: Record<number, MessageDirection> = {
  0: 'incoming',
  1: 'outgoing',
  2: 'activity',
  3: 'template',
};


/**
 * Chatwoot's attachment `file_type` onto this app's narrower `kind`.
 *
 * Chatwoot has more types than this app renders (location, contact, story_mention and others);
 * anything without a viewer falls back to 'document', which at least offers a download link
 * rather than rendering nothing.
 */
const ATTACHMENT_KINDS: Record<string, AttachmentKind> = {
  image: 'image',
  audio: 'audio',
  video: 'video',
  file: 'document',
};

/** Bytes to the short label the bubble shows. */
const formatBytes = (bytes: number): string => {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** Chatwoot sends no filename, so it is taken from the URL's last path segment. */
const filenameFromUrl = (url: string): string => {
  try {
    const path = new URL(url, 'http://placeholder.invalid').pathname;
    return decodeURIComponent(path.split('/').filter(Boolean).pop() ?? 'attachment');
  } catch {
    return 'attachment';
  }
};

/**
 * Points an attachment at the gateway instead of at Chatwoot's public hostname.
 *
 * Chatwoot builds `data_url` from `FRONTEND_URL`. With a cloudflared quick tunnel that hostname
 * changes on every restart, so links stored in - and rendered from - older messages point at a
 * host that no longer resolves: images render broken and the thread looks corrupted even though
 * the file is intact. Only the host is stale, never the path.
 *
 * So the host is discarded and the ActiveStorage path is re-hung off the gateway, which fetches
 * it from Chatwoot over localhost. That works with no tunnel running and survives a restart.
 *
 * A URL that is not an ActiveStorage path is left exactly as it is: a blob: URL from an
 * optimistic upload, or a remote CDN link, must not be rewritten.
 */
const ACTIVE_STORAGE = /\/rails\/active_storage\/(blobs|representations)\/(redirect|proxy)\//;

export const toGatewayAttachmentUrl = (url: string): string => {
  if (!url || !ACTIVE_STORAGE.test(url)) return url;
  try {
    const parsed = new URL(url, environment.gatewayOrigin);
    return `${environment.gatewayOrigin}/attachments${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
};

export const mapAttachment = (raw: unknown): MessageAttachment | undefined => {
  const d = asRecord(raw);
  const url = str(d['data_url'] ?? d['thumb_url']);
  if (!url) return undefined;

  return {
    kind: ATTACHMENT_KINDS[str(d['file_type']).toLowerCase()] ?? 'document',
    url: toGatewayAttachmentUrl(url),
    filename: filenameFromUrl(url),
    sizeLabel: formatBytes(num(d['file_size'])),
  };
};

export const mapMessage = (raw: unknown): ConversationMessage => {
  const d = asRecord(raw);
  const sender = asRecord(d['sender']);
  const contentAttributes = asRecord(d['content_attributes']);

  // message_type is an integer in REST payloads and a string in webhook payloads; accept both.
  const rawType = d['message_type'];
  const direction: MessageDirection =
    typeof rawType === 'string'
      ? ((['incoming', 'outgoing', 'activity', 'template'].includes(rawType)
          ? rawType
          : 'activity') as MessageDirection)
      : (DIRECTIONS[num(rawType)] ?? 'activity');

  const isAgent = str(sender['type']) === 'user';

  // This app renders one attachment per bubble; Chatwoot can send several, so the first is
  // shown and the rest are reachable through the thread in Chatwoot itself.
  const attachments = Array.isArray(d['attachments']) ? d['attachments'] : [];
  const attachment = attachments.length > 0 ? mapAttachment(attachments[0]) : undefined;

  return {
    id: num(d['id']),
    // On a message, Chatwoot's conversation_id is the conversation's DISPLAY id.
    conversationId: num(d['conversation_id']),
    direction,
    content: str(d['content']),
    private: d['private'] === true,
    status: (str(d['status'], 'sent') as MessageDeliveryStatus),
    attachment,
    failedReason: str(contentAttributes['external_error']) || undefined,
    senderAgentId: isAgent ? num(sender['id']) : null,
    senderLabel: str(sender['name']) || undefined,
    createdAt: toIso(d['created_at']),
  };
};

export const mapConversation = (raw: unknown): Conversation => {
  const d = asRecord(raw);
  const meta = asRecord(d['meta']);
  const contact = asRecord(meta['sender']);
  const assignee = meta['assignee'] != null ? asRecord(meta['assignee']) : null;

  // The list endpoint seeds `messages` with only the latest; `last_non_activity_message` is a
  // better preview when the newest entry is a system line.
  const preview = d['last_non_activity_message'] ?? (Array.isArray(d['messages']) ? d['messages'][0] : null);
  const previewRecord = asRecord(preview);

  const lastActivity = toIso(d['last_activity_at'] ?? d['timestamp']);

  return {
    // `id` IS the display id on every conversation payload.
    id: num(d['id']),
    inboxId: num(d['inbox_id']),
    contactId: num(contact['id']),
    status: (str(d['status'], 'open') as ConversationStatus),
    assigneeId: assignee ? num(assignee['id']) : null,
    teamId: meta['team'] != null ? num(asRecord(meta['team'])['id']) : null,
    unreadCount: num(d['unread_count']),
    // Not derivable from this payload, so it is not claimed. It used to be mapped from
    // last_activity_at, which moves on *outbound* activity too — an agent's own reply reset the
    // countdown, and the window read as open after it had closed. That was survivable while the
    // UI showed only open/closed, because can_reply covered for it; it stops being survivable
    // the moment a number is on screen. ConversationsService.lastInboundAtFor derives the real
    // anchor from the thread's incoming messages, and bumpPreview sets this field when an
    // inbound message actually arrives.
    waLastInboundAt: null,
    snoozedUntil: d['snoozed_until'] != null ? toIso(d['snoozed_until']) : null,
    lastMessageAt: lastActivity,
    lastMessagePreview: str(previewRecord['content']),
    createdAt: toIso(d['created_at']),

    labels: Array.isArray(d['labels']) ? (d['labels'] as unknown[]).map(String) : [],
    priority: (nullableStr(d['priority']) as Conversation['priority']) ?? null,

    muted: d['muted'] === true,
    additionalAttributes: asRecord(d['additional_attributes']),
    customAttributes: asRecord(d['custom_attributes']),
  };
};

/** Chatwoot reports whether the channel's reply window is open; prefer it over local guessing. */
export const canReplyOf = (raw: unknown): boolean => asRecord(raw)['can_reply'] !== false;
