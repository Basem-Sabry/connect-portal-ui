import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface CannedResponse {
  id: number;
  shortCode: string;
  content: string;
}

/**
 * Chatwoot's saved replies.
 *
 * Note the response shape: `/canned_responses` returns a **bare array**, not the `{payload}`
 * envelope most of this API uses. Reading `res.payload` here would silently yield nothing.
 */
@Injectable({ providedIn: 'root' })
export class CannedResponsesService {
  private readonly http = inject(HttpClient);

  private readonly _responses = signal<CannedResponse[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly responses = this._responses.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private loaded = false;

  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    this._loading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>[]>(`${environment.api}/canned_responses`),
      );
      this._responses.set(
        (res ?? []).map((r) => ({
          id: Number(r['id'] ?? 0),
          shortCode: String(r['short_code'] ?? ''),
          content: String(r['content'] ?? ''),
        })),
      );
      this.loaded = true;
    } catch (err) {
      // An empty list is a fine outcome for the composer: the button says there are none.
      // The settings screen shows the reason.
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  async create(shortCode: string, content: string): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(
        this.http.post<unknown>(`${environment.api}/canned_responses`, {
          short_code: shortCode,
          content,
        }),
      ),
    );
  }

  async update(id: number, shortCode: string, content: string): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(
        this.http.patch<unknown>(`${environment.api}/canned_responses/${id}`, {
          short_code: shortCode,
          content,
        }),
      ),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.delete<unknown>(`${environment.api}/canned_responses/${id}`)),
    );
  }

  private async write(action: () => Promise<unknown>): Promise<boolean> {
    this._error.set(null);
    try {
      await action();
      await this.load(true);
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }
}
