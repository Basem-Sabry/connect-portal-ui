import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

/**
 * The rewrite operations Chatwoot's `Captain::RewriteService` accepts.
 *
 * This list is not a guess: `ALLOWED_OPERATIONS` in that service is
 * `[fix_spelling_grammar, improve]` plus the five tones, and it raises `ArgumentError` on
 * anything else. Adding a plausible-sounding operation here would produce a 500, not a no-op.
 */
export type RewriteOperation =
  | 'improve'
  | 'fix_spelling_grammar'
  | 'casual'
  | 'professional'
  | 'friendly'
  | 'confident'
  | 'straightforward';

export interface RewriteResult {
  ok: boolean;
  text?: string;
  error?: string;
}

/**
 * Agent-assist writing, backed by Chatwoot's own Captain tasks API through the gateway.
 *
 * Deliberately **not** a direct call to an LLM from this app. Chatwoot already owns the key,
 * the prompts and the rate limiting, and its `improve` operation renders the actual conversation
 * into the prompt (`conversation.to_llm_text`), so a rewrite here knows who is being replied to
 * and what was said. Calling a model directly would mean re-implementing all of that, worse,
 * and shipping a second API key to maintain.
 *
 * The feature is inert until an OpenAI key is set on the account's OpenAI integration, at which
 * point Chatwoot answers normally. Until then it returns a specific 422 that is surfaced
 * verbatim rather than being flattened into "something went wrong".
 */
@Injectable({ providedIn: 'root' })
export class AiWriterService {
  private readonly http = inject(HttpClient);

  private readonly _running = signal(false);
  readonly running = this._running.asReadonly();

  /**
   * `conversationDisplayId` is required for `improve`, which builds its prompt from the thread.
   * The other operations ignore it, so it is always sent rather than conditionally.
   */
  async rewrite(
    content: string,
    operation: RewriteOperation,
    conversationDisplayId: number,
  ): Promise<RewriteResult> {
    const text = content.trim();
    if (!text) return { ok: false, error: 'Write something first.' };

    this._running.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ message?: string; error?: string }>(
          `${environment.api}/captain/tasks/rewrite`,
          { content: text, operation, conversation_display_id: conversationDisplayId },
        ),
      );

      // A 200 with a null message means Captain declined rather than failed - usually nothing
      // worth changing. Saying so beats silently leaving the draft alone.
      if (!res?.message) return { ok: false, error: res?.error ?? 'Captain had no suggestion for this draft.' };
      return { ok: true, text: res.message };
    } catch (err) {
      // Chatwoot's errors here are specific and actionable ("Captain AI API key is not
      // configured."), so they go straight to the agent.
      return { ok: false, error: ApiError.from(err).detail };
    } finally {
      this._running.set(false);
    }
  }
}

/** Menu labels, kept beside the operations so the two cannot drift apart. */
export const REWRITE_ACTIONS: { operation: RewriteOperation; label: string; hint?: string }[] = [
  { operation: 'improve', label: 'Improve', hint: 'Uses the conversation for context' },
  { operation: 'fix_spelling_grammar', label: 'Fix spelling & grammar' },
];

export const TONE_ACTIONS: { operation: RewriteOperation; label: string }[] = [
  { operation: 'professional', label: 'Professional' },
  { operation: 'friendly', label: 'Friendly' },
  { operation: 'casual', label: 'Casual' },
  { operation: 'confident', label: 'Confident' },
  { operation: 'straightforward', label: 'Straightforward' },
];
