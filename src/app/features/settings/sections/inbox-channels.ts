/**
 * The channel catalogue, mirroring Chatwoot's own `ChannelList.vue`.
 *
 * Order and wording follow Chatwoot so the screen is recognisable to anyone who has used it.
 * Two of its entries are deliberately absent: `tiktok`, which Chatwoot itself only renders when
 * `window.chatwootConfig.tiktokAppId` is set, and it is not on this installation.
 *
 * `comingSoon` marks a channel this app cannot create yet. The tile still renders - the point of
 * the screen is to show what the product will support - but it is inert and says so, rather than
 * opening a form that cannot finish.
 */
export interface ChannelOption {
  key: string;
  title: string;
  description: string;
  /** Brand tint for the tile's glyph, so the grid reads like Chatwoot's. */
  color: string;
  comingSoon: boolean;
}

export const CHANNEL_OPTIONS: ChannelOption[] = [
  {
    key: 'website',
    title: 'Website',
    description: 'Add a live chat widget to your website and talk to visitors in real time.',
    color: '#1F93FF',
    comingSoon: true,
  },
  {
    key: 'facebook',
    title: 'Messenger',
    description: 'Connect a Facebook page and handle Messenger conversations here.',
    color: '#0084FF',
    comingSoon: true,
  },
  {
    key: 'whatsapp',
    title: 'WhatsApp',
    description: 'Connect a WhatsApp Business number through Cloud API or a provider.',
    color: '#25D366',
    comingSoon: false,
  },
  {
    key: 'sms',
    title: 'SMS',
    description: 'Send and receive text messages through Twilio or Bandwidth.',
    color: '#8E5CF7',
    comingSoon: true,
  },
  {
    key: 'email',
    title: 'Email',
    description: 'Turn an inbox into a shared mailbox your whole team can answer.',
    color: '#E5484D',
    comingSoon: true,
  },
  {
    key: 'api',
    title: 'API',
    description: 'Build your own channel and push messages in over the API.',
    color: '#6B6B74',
    comingSoon: true,
  },
  {
    key: 'telegram',
    title: 'Telegram',
    description: 'Connect a Telegram bot and answer its chats from here.',
    color: '#26A5E4',
    comingSoon: true,
  },
  {
    key: 'line',
    title: 'LINE',
    description: 'Connect a LINE official account and reply to its messages.',
    color: '#06C755',
    comingSoon: true,
  },
  {
    key: 'instagram',
    title: 'Instagram',
    description: 'Handle Instagram direct messages alongside your other channels.',
    color: '#E1306C',
    comingSoon: true,
  },
  {
    key: 'voice',
    title: 'Voice',
    description: 'Take inbound calls and keep recordings and transcripts with the conversation.',
    color: '#F59E0B',
    comingSoon: true,
  },
  {
    key: 'whatsapp_call',
    title: 'WhatsApp Call',
    description: 'Accept WhatsApp voice calls on a connected business number.',
    color: '#25D366',
    comingSoon: true,
  },
];
