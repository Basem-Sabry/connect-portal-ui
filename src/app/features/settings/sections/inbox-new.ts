import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CHANNEL_OPTIONS, ChannelOption } from './inbox-channels';

/**
 * "Create an inbox", following Chatwoot's flow: pick a channel, configure it, add agents, done.
 *
 * Chatwoot presents this as a numbered wizard, so the step rail is rendered here even though
 * only the first step is reachable - it is what tells you the shape of the job before you start,
 * and it is the frame the remaining steps will slot into.
 */
@Component({
  selector: 'app-inbox-new',
  templateUrl: './inbox-new.html',
  host: { class: 'block' },
})
export class InboxNew {
  private readonly router = inject(Router);

  protected readonly channels = CHANNEL_OPTIONS;

  /** Chatwoot's four steps. Shown for orientation; only "Choose channel" is live. */
  protected readonly steps = [
    { label: 'Choose channel', done: false },
    { label: 'Create inbox', done: false },
    { label: 'Add agents', done: false },
    { label: 'Voilà!', done: false },
  ];

  /** The tile the pointer is explaining, so the reason is specific rather than a generic tooltip. */
  protected readonly explaining = signal<string | null>(null);

  protected readonly available = computed(() => this.channels.filter((c) => !c.comingSoon));
  protected readonly anyAvailable = computed(() => this.available().length > 0);

  select(channel: ChannelOption): void {
    if (channel.comingSoon) return;
    void this.router.navigate(['/settings/inboxes/new', channel.key]);
  }

  back(): void {
    void this.router.navigateByUrl('/settings/inboxes');
  }
}
