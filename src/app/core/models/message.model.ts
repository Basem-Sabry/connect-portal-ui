export type MessageDirection = 'incoming' | 'outgoing' | 'activity' | 'template';
export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
export type AttachmentKind = 'image' | 'document' | 'audio' | 'video';

export interface MessageAttachment {
  kind: AttachmentKind;
  url: string;
  filename: string;
  sizeLabel: string;
}

export interface ConversationMessage {
  id: number;
  conversationId: number;
  direction: MessageDirection;
  content: string;
  private: boolean;
  attachment?: MessageAttachment;
  status: MessageDeliveryStatus;
  failedReason?: string;
  senderAgentId: number | null;
  senderLabel?: string;
  createdAt: string;
}
