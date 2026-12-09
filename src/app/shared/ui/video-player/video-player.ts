import { Component, input, signal } from '@angular/core';

/**
 * Inline player for a message's video attachment.
 *
 * Unlike audio, this keeps the browser's own controls. They are the right choice here: they
 * carry fullscreen, picture-in-picture and scrub previews, all of which a hand-built video
 * player would have to give up. What the native element does not give is a readable failure,
 * so that is what this adds - a codec the browser cannot decode otherwise leaves a black
 * rectangle with no explanation.
 */
@Component({
  selector: 'ui-video-player',
  template: `
    @if (failed()) {
      <div class="flex items-center gap-2.5 rounded-xl border border-ink-100 bg-surface px-2.5 py-2">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-500">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 7.5h10a1 1 0 011 1v7a1 1 0 01-1 1H4a1 1 0 01-1-1v-7a1 1 0 011-1zM16 11l4-2.5v7L16 13" />
          </svg>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-xs text-ink-700">This video cannot be played in the browser.</span>
          <a [href]="src()" target="_blank" rel="noopener"
             class="text-xs font-medium text-brand-600 hover:text-brand-700">Open the file</a>
        </span>
      </div>
    } @else {
      <!-- playsinline matters on iOS: without it, tapping play takes over the whole screen
           instead of playing inside the conversation. -->
      <video [src]="src()" controls playsinline preload="metadata"
             class="max-h-60 w-full rounded-xl bg-ink-900"
             (error)="failed.set(true)"></video>
    }
  `,
  host: { class: 'block w-full min-w-0' },
})
export class VideoPlayer {
  readonly src = input.required<string>();

  protected readonly failed = signal(false);
}
