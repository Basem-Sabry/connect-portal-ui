export interface WhatsAppInbox {
  id: number;
  name: string;
  phoneNumber: string;
  inboxIdentifier: string;
  enableAutoAssignment: boolean;
  callbackWebhookUrl: string;
  csatOnResolve: boolean;
  createdAt: string;

  /**
   * Chatwoot channel class, e.g. `Channel::Whatsapp`. Needed because several endpoints exist
   * only for certain channels - message_templates returns 422 on anything but WhatsApp.
   */
  channelType?: string;
}
