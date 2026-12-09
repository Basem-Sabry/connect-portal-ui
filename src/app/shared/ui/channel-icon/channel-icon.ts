import { Component, computed, input } from '@angular/core';

export type ChannelGlyph = 'whatsapp' | 'email' | 'api' | 'web' | 'sms' | 'other';

/**
 * Chatwoot's `channel_type` onto a glyph.
 *
 * Kept here rather than in each caller because the same mapping is needed in three places -
 * the sidebar's channel list, the badge on a conversation avatar, and the thread header - and
 * three copies would drift the moment a channel is added.
 */
const GLYPHS: Record<string, ChannelGlyph> = {
  'Channel::Whatsapp': 'whatsapp',
  'Channel::Email': 'email',
  'Channel::Api': 'api',
  'Channel::WebWidget': 'web',
  'Channel::Sms': 'sms',
  'Channel::TwilioSms': 'sms',
};

export const glyphFor = (channelType: string | undefined): ChannelGlyph =>
  GLYPHS[channelType ?? ''] ?? 'other';

@Component({
  selector: 'ui-channel-icon',
  template: `
    @switch (glyph()) {
      @case ('whatsapp') {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.04 2C6.6 2 2.2 6.4 2.2 11.84c0 1.74.46 3.44 1.32 4.94L2 22l5.34-1.4a9.8 9.8 0 004.7 1.2h.01c5.43 0 9.84-4.4 9.84-9.84C21.89 6.4 17.48 2 12.04 2zm5.72 14.06c-.24.68-1.4 1.3-1.94 1.34-.5.05-.98.23-3.3-.69-2.78-1.1-4.55-3.95-4.69-4.14-.14-.18-1.12-1.49-1.12-2.84s.71-2.02.96-2.29c.25-.27.55-.34.73-.34l.52.01c.17.01.4-.06.62.48.24.57.8 1.97.87 2.11.07.14.12.3.02.49-.1.18-.14.3-.28.46l-.42.48c-.14.14-.28.29-.12.57.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.28.14.44.12.6-.07.17-.2.7-.81.88-1.09.19-.27.37-.23.63-.14.25.1 1.63.77 1.9.91.28.14.47.21.54.32.07.12.07.66-.17 1.33z" />
        </svg>
      }
      @case ('email') {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M3.8 7.5l8.2 5.6 8.2-5.6" />
        </svg>
      }
      @case ('api') {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9.5 7.5L5 12l4.5 4.5M14.5 7.5L19 12l-4.5 4.5" />
        </svg>
      }
      @case ('sms') {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M20 11.5a7.5 7.5 0 01-10.9 6.7L4 19.5l1.3-4.1A7.5 7.5 0 1120 11.5z" />
        </svg>
      }
      @case ('web') {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <circle cx="12" cy="12" r="8.4" />
          <path stroke-linecap="round" d="M3.8 9.4h16.4M3.8 14.6h16.4M12 3.7c-3.5 4.6-3.5 12 0 16.6 3.5-4.6 3.5-12 0-16.6z" />
        </svg>
      }
      @default {
        <svg [style.width.px]="size()" [style.height.px]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M20 12a8 8 0 01-11.6 7.1L4 20l.9-4.4A8 8 0 1120 12z" />
        </svg>
      }
    }
  `,
  host: { class: 'inline-flex shrink-0 items-center justify-center' },
})
export class ChannelIcon {
  readonly channelType = input<string | undefined>(undefined);
  readonly size = input<number>(16);

  protected readonly glyph = computed(() => glyphFor(this.channelType()));
}
