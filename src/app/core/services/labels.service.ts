import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface Label {
  id: number;
  title: string;
  description: string;
  color: string;
  showOnSidebar: boolean;
}

export interface LabelInput {
  title: string;
  description: string;
  color: string;
  showOnSidebar: boolean;
}

/** Chatwoot's own label palette, so a label made here looks native in Chatwoot's dashboard. */
export const LABEL_COLORS = [
  '#FF6E6E', '#F99D18', '#F2C94C', '#6BB96B', '#28C3C3',
  '#2F80ED', '#5D5FEF', '#9B51E0', '#E668C8', '#8492A6',
];

/**
 * Conversation labels.
 *
 * `title` is the identifier Chatwoot applies to conversations, and it rejects whitespace -
 * labels are slugs, not sentences. That is enforced here rather than left to a 422, because
 * the server's message ("Title is invalid") does not say why.
 */
@Injectable({ providedIn: 'root' })
export class LabelsService {
  private readonly http = inject(HttpClient);

  private readonly _labels = signal<Label[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly labels = this._labels.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private loaded = false;

  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown[] }>(`${environment.api}/labels`),
      );
      this._labels.set((res?.payload ?? []).map(toLabel));
      this.loaded = true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  /** Chatwoot stores a label title as a slug; this is the same transform its own form applies. */
  static slugify(title: string): string {
    return title.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '');
  }

  async create(input: LabelInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.post<{ payload: unknown }>(`${environment.api}/labels`, toBody(input))),
    );
  }

  async update(id: number, input: LabelInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.patch<{ payload: unknown }>(`${environment.api}/labels/${id}`, toBody(input))),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() => firstValueFrom(this.http.delete<unknown>(`${environment.api}/labels/${id}`)));
  }

  /**
   * Runs a write, then reloads.
   *
   * A reload rather than patching the local array: Chatwoot normalises the title and assigns
   * colours of its own, so the authoritative record is the one it returns on the next read.
   */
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

const toLabel = (raw: unknown): Label => {
  const d = (raw ?? {}) as Record<string, unknown>;
  return {
    id: Number(d['id'] ?? 0),
    title: String(d['title'] ?? ''),
    description: d['description'] == null ? '' : String(d['description']),
    color: String(d['color'] ?? '#8492A6'),
    showOnSidebar: d['show_on_sidebar'] !== false,
  };
};

const toBody = (input: LabelInput) => ({
  title: LabelsService.slugify(input.title),
  description: input.description,
  color: input.color,
  show_on_sidebar: input.showOnSidebar,
});
