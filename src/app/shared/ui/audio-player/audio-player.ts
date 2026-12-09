import { Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';

/** Playback rates offered, in the order the button cycles them. */
const SPEEDS = [1, 1.5, 2];

/**
 * Inline player for a message's audio attachment.
 *
 * Replaces the browser's own `<audio controls>`, which renders at a different size and in a
 * different style in every browser and is far too wide for a chat bubble. The element is still
 * an `<audio>` underneath, just hidden - it does the decoding, buffering and seeking, so none
 * of that is reimplemented here.
 *
 * Voice notes are the common case on WhatsApp, which is why the scrubber and the elapsed time
 * are the prominent parts and the filename is not shown at all.
 */
@Component({
  selector: 'ui-audio-player',
  template: `
    <div class="flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-ink-100 bg-surface px-2.5 py-2">
      <button type="button" (click)="toggle()"
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
              [disabled]="failed()"
              [attr.aria-label]="playing() ? 'Pause' : 'Play'">
        @if (playing()) {
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="7" y="5" width="3.5" height="14" rx="1" />
            <rect x="13.5" y="5" width="3.5" height="14" rx="1" />
          </svg>
        } @else {
          <svg class="h-4 w-4 translate-x-[1px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5.14v13.72a1 1 0 001.5.87l11-6.86a1 1 0 000-1.74l-11-6.86A1 1 0 008 5.14z" />
          </svg>
        }
      </button>

      <div class="min-w-0 flex-1">
        @if (failed()) {
          <p class="text-xs text-danger-500">This audio cannot be played in the browser.</p>
          <a [href]="src()" target="_blank" rel="noopener"
             class="text-xs font-medium text-brand-600 hover:text-brand-700">Open the file</a>
        } @else {
          <!-- Range input rather than a styled div: it is keyboard-operable and announced as a
               slider for free, which a div with a drag handler is not. -->
          <input type="range" min="0" [max]="duration() || 0" step="0.01"
                 [value]="position()"
                 (input)="seek($any($event.target).valueAsNumber)"
                 class="h-1 w-full cursor-pointer appearance-none rounded-full bg-ink-100 accent-brand-600"
                 [style.background]="trackGradient()"
                 aria-label="Seek" />
          <div class="mt-1 flex items-center justify-between gap-2">
            <span class="font-mono text-[11px] tabular-nums text-ink-500">
              {{ clock(position()) }} / {{ duration() ? clock(duration()) : '--:--' }}
            </span>
            <button type="button" (click)="cycleSpeed()"
                    class="rounded px-1.5 text-[11px] font-medium text-ink-500 transition hover:bg-surface-muted hover:text-ink-900"
                    aria-label="Playback speed">
              {{ speed() }}&times;
            </button>
          </div>
        }
      </div>

      <audio #el [src]="src()" preload="metadata" class="hidden"
             (loadedmetadata)="onMetadata()"
             (timeupdate)="position.set(el.currentTime)"
             (play)="playing.set(true)"
             (pause)="playing.set(false)"
             (ended)="onEnded()"
             (error)="failed.set(true)"></audio>
    </div>
  `,
  host: { class: 'block w-full min-w-0' },
})
export class AudioPlayer {
  readonly src = input.required<string>();

  private readonly el = viewChild.required<ElementRef<HTMLAudioElement>>('el');

  protected readonly playing = signal(false);
  protected readonly failed = signal(false);
  protected readonly position = signal(0);
  protected readonly duration = signal(0);
  protected readonly speed = signal(1);

  /** Filled portion of the scrubber, drawn as a gradient so no second element is needed. */
  protected readonly trackGradient = computed(() => {
    const total = this.duration();
    const pct = total > 0 ? Math.min(100, (this.position() / total) * 100) : 0;
    return `linear-gradient(to right, var(--color-brand-600) ${pct}%, var(--color-ink-100) ${pct}%)`;
  });

  protected onMetadata(): void {
    const audio = this.el().nativeElement;
    // A stream with no container-level duration reports Infinity; showing that as a time would
    // be worse than showing nothing, so it is left unset and the UI prints --:--.
    this.duration.set(Number.isFinite(audio.duration) ? audio.duration : 0);
    this.failed.set(false);
  }

  protected toggle(): void {
    const audio = this.el().nativeElement;
    if (audio.paused) {
      // play() rejects when the browser has no decoder for the media type, which is the usual
      // reason a voice note does not start. Catching it turns a dead button into a message.
      void audio.play().catch(() => this.failed.set(true));
    } else {
      audio.pause();
    }
  }

  protected seek(seconds: number): void {
    const audio = this.el().nativeElement;
    if (!Number.isFinite(seconds)) return;
    audio.currentTime = seconds;
    this.position.set(seconds);
  }

  protected cycleSpeed(): void {
    const next = SPEEDS[(SPEEDS.indexOf(this.speed()) + 1) % SPEEDS.length];
    this.speed.set(next);
    this.el().nativeElement.playbackRate = next;
  }

  protected onEnded(): void {
    this.playing.set(false);
    // Rewound so the next press starts from the beginning rather than sitting at the end.
    this.position.set(0);
    this.el().nativeElement.currentTime = 0;
  }

  protected clock(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }
}
