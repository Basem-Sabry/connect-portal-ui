import { Component, computed, input } from '@angular/core';
import { ConversationMessage } from '../../../../core/models/message.model';
import { clockTime } from '../../../../core/util/time.util';
import { AudioPlayer } from '../../../../shared/ui/audio-player/audio-player';
import { VideoPlayer } from '../../../../shared/ui/video-player/video-player';

@Component({
  selector: 'app-message-bubble',
  templateUrl: './message-bubble.html',
  imports: [AudioPlayer, VideoPlayer],
})
export class MessageBubble {
  readonly message = input.required<ConversationMessage>();
  readonly senderName = input<string>('');
  readonly resend = input<(messageId: number) => void>(() => {});

  /** The customer's avatar, shown beside their own messages so a long thread stays attributable. */
  readonly contactInitials = input<string>('');
  readonly contactColor = input<string>('#647066');

  protected readonly time = computed(() => clockTime(this.message().createdAt));
  protected readonly isMine = computed(() => this.message().direction === 'outgoing' || this.message().direction === 'template');
  protected readonly isTemplate = computed(() => this.message().direction === 'template');

  /**
   * Outgoing messages are a brand *tint*, not solid brand.
   *
   * A thread is mostly agent replies, and a column of saturated red blocks is hard to read for
   * any length of time; the tint keeps dark text on a light surface while still being instantly
   * distinguishable from the customer's white bubbles.
   */
  protected readonly bubbleClass = computed(() => {
    if (this.isTemplate()) return 'bg-accent-50 text-ink-900 ring-1 ring-accent-100';
    if (this.isMine()) return 'bg-brand-50 text-ink-900 ring-1 ring-brand-100';
    return 'bg-surface-raised text-ink-900 ring-1 ring-ink-100';
  });

  protected readonly chipClass = computed(() =>
    this.isTemplate() ? 'bg-accent-100/60' : this.isMine() ? 'bg-brand-100/60' : 'bg-surface-muted',
  );

  /** Who sent it and when, as one line — matching how the mockup labels each bubble. */
  protected readonly metaLabel = computed(() => {
    const name = this.senderName();
    return name ? `${name} · ${this.time()}` : this.time();
  });

  protected onResend(): void {
    this.resend()(this.message().id);
  }
}
