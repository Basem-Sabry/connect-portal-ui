import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../../../core/http/api-error';
import { AgentsService } from '../../../core/services/agents.service';
import { fullDateTime } from '../../../core/util/time.util';

interface AuditEntry {
  id: number;
  action: string;
  auditableType: string;
  auditableId: number;
  userId: number | null;
  createdAt: string;
  changes: { field: string; from: string; to: string }[];
}

@Component({
  selector: 'app-audit-settings',
  templateUrl: './audit-settings.html',
  host: { class: 'block' },
})
export class AuditSettings {
  private readonly http = inject(HttpClient);
  private readonly agentsService = inject(AgentsService);

  protected readonly entries = signal<AuditEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly perPage = signal(25);

  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.perPage())));
  protected readonly hasPrevious = computed(() => this.page() > 1);
  protected readonly hasNext = computed(() => this.page() < this.totalPages());

  protected readonly fullDateTime = fullDateTime;

  constructor() {
    void this.load(1);
  }

  async load(page: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      // A fifth response shape: `/audit_logs` returns its rows under `audit_logs` with the
      // paging fields as siblings, rather than the `payload` + `meta` envelope used elsewhere.
      const res = await firstValueFrom(
        this.http.get<{
          audit_logs?: Record<string, unknown>[];
          current_page?: number;
          total_entries?: number;
          per_page?: number;
        }>(`${environment.api}/audit_logs`, { params: { page } }),
      );

      this.entries.set((res?.audit_logs ?? []).map(toEntry));
      this.page.set(Number(res?.current_page ?? page));
      this.total.set(Number(res?.total_entries ?? 0));
      this.perPage.set(Number(res?.per_page ?? 25));
    } catch (err) {
      this.error.set(ApiError.from(err).detail);
    } finally {
      this.loading.set(false);
    }
  }

  /** Audit rows carry a user id only; the name comes from the agents the app already holds. */
  actorName(userId: number | null): string {
    if (userId === null) return 'System';
    return this.agentsService.getById(userId)?.name ?? `User ${userId}`;
  }

  /** `Inbox` / `create` reads better as "Created inbox". */
  describe(entry: AuditEntry): string {
    const subject = entry.auditableType.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    const verb = ACTION_VERBS[entry.action] ?? entry.action;
    return `${verb} ${subject} #${entry.auditableId}`;
  }
}

const ACTION_VERBS: Record<string, string> = {
  create: 'Created',
  update: 'Updated',
  destroy: 'Deleted',
  sign_in: 'Signed in to',
  sign_out: 'Signed out of',
};

const toEntry = (raw: Record<string, unknown>): AuditEntry => {
  // `audited_changes` is `{field: [from, to]}` on an update and `{field: value}` on a create.
  const raw_changes = (raw['audited_changes'] ?? {}) as Record<string, unknown>;
  const changes = Object.entries(raw_changes).map(([field, value]) => {
    const pair = Array.isArray(value) ? value : [null, value];
    return {
      field: field.replace(/_/g, ' '),
      from: pair[0] == null ? '—' : String(pair[0]),
      to: pair[1] == null ? '—' : String(pair[1]),
    };
  });

  return {
    id: Number(raw['id'] ?? 0),
    action: String(raw['action'] ?? ''),
    auditableType: String(raw['auditable_type'] ?? 'Record'),
    auditableId: Number(raw['auditable_id'] ?? 0),
    userId: raw['user_id'] == null ? null : Number(raw['user_id']),
    createdAt: raw['created_at'] == null ? '' : String(raw['created_at']),
    changes,
  };
};
