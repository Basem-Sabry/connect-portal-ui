export type ConversationStatus = 'open' | 'pending' | 'resolved' | 'snoozed';

/** Chatwoot's `enum priority: { low: 0, medium: 1, high: 2, urgent: 3 }`; null means none set. */
export type ConversationPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface Conversation {
  id: number;
  inboxId: number;
  contactId: number;
  status: ConversationStatus;
  assigneeId: number | null;
  teamId: number | null;
  unreadCount: number;
  /** When the customer last wrote. Null until an inbound message proves it; never inferred. */
  waLastInboundAt: string | null;
  snoozedUntil: string | null;
  lastMessageAt: string;
  lastMessagePreview: string;
  createdAt: string;

  /** Label *titles*, which is what Chatwoot's conversation-labels endpoint takes and returns. */
  labels: string[];
  priority: ConversationPriority | null;

  muted: boolean;

  /**
   * Chatwoot's fixed bag for this conversation: browser, operating system, referer and
   * `initiated_at`.
   *
   * Only the web widget fills it. On a WhatsApp, email or API conversation it is `{}`, so the
   * panel shows these rows only when they actually arrive rather than printing a column of
   * "Not available".
   */
  additionalAttributes: Record<string, unknown>;

  /** Account-defined fields; keys are whatever the account configured. */
  customAttributes: Record<string, unknown>;
}
