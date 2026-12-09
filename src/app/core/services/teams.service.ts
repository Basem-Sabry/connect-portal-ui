import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface Team {
  id: number;
  name: string;
  description: string;
  allowAutoAssign: boolean;
  /** Filled lazily by {@link loadMembers}; undefined means "not fetched", not "empty". */
  memberIds?: number[];
}

export interface TeamInput {
  name: string;
  description: string;
  allowAutoAssign: boolean;
}

/**
 * Teams, and who is in them.
 *
 * Two contract details that are easy to get wrong and fail loudly only at runtime:
 *
 *  - The write body is **nested** under `team`. `TeamsController#permitted_params` does
 *    `params.require(:team)`, so a flat body is a 400, not a partial update.
 *  - Membership is set with **PATCH** on the `team_members` collection, not POST. POST only
 *    adds; PATCH diffs the list you send against the current one and both adds and removes.
 *    Using POST for an editor would make removing someone silently impossible.
 */
@Injectable({ providedIn: 'root' })
export class TeamsService {
  private readonly http = inject(HttpClient);

  private readonly _teams = signal<Team[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly teams = this._teams.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private loaded = false;

  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>[]>(`${environment.api}/teams`),
      );
      // A bare array, like /canned_responses - not the `payload` envelope.
      this._teams.set((res ?? []).map(toTeam));
      this.loaded = true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  /** The agent ids on a team. Stored on the team so the list can show counts without refetching. */
  async loadMembers(teamId: number): Promise<number[]> {
    try {
      const res = await firstValueFrom(
        this.http.get<Record<string, unknown>[]>(`${environment.api}/teams/${teamId}/team_members`),
      );
      const ids = (res ?? []).map((m) => Number(m['id'] ?? 0)).filter(Boolean);
      this._teams.update((list) =>
        list.map((team) => (team.id === teamId ? { ...team, memberIds: ids } : team)),
      );
      return ids;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return [];
    }
  }

  async create(input: TeamInput): Promise<Team | null> {
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<Record<string, unknown>>(`${environment.api}/teams`, { team: toBody(input) }),
      );
      await this.load(true);
      return res ? toTeam(res) : null;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return null;
    }
  }

  async update(id: number, input: TeamInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.patch<unknown>(`${environment.api}/teams/${id}`, { team: toBody(input) })),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() => firstValueFrom(this.http.delete<unknown>(`${environment.api}/teams/${id}`)));
  }

  /** Replaces the membership wholesale; see the class comment on why this is PATCH. */
  async setMembers(teamId: number, userIds: number[]): Promise<boolean> {
    this._error.set(null);
    try {
      await firstValueFrom(
        this.http.patch<unknown>(`${environment.api}/teams/${teamId}/team_members`, { user_ids: userIds }),
      );
      await this.loadMembers(teamId);
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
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

const toTeam = (raw: Record<string, unknown>): Team => ({
  id: Number(raw['id'] ?? 0),
  name: String(raw['name'] ?? ''),
  description: raw['description'] == null ? '' : String(raw['description']),
  allowAutoAssign: raw['allow_auto_assign'] !== false,
});

const toBody = (input: TeamInput) => ({
  name: input.name.trim(),
  description: input.description.trim(),
  allow_auto_assign: input.allowAutoAssign,
});
