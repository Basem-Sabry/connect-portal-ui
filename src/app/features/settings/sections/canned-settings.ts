import { Component, computed, inject, signal } from '@angular/core';
import { CannedResponse, CannedResponsesService } from '../../../core/services/canned-responses.service';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-canned-settings',
  imports: [Modal],
  templateUrl: './canned-settings.html',
  host: { class: 'block' },
})
export class CannedSettings {
  protected readonly service = inject(CannedResponsesService);

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<CannedResponse | null>(null);
  protected readonly confirmingDelete = signal<CannedResponse | null>(null);
  protected readonly busy = signal(false);
  protected readonly query = signal('');

  protected readonly shortCode = signal('');
  protected readonly content = signal('');

  protected readonly canSave = computed(() => !!this.shortCode().trim() && !!this.content().trim());

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.service.responses();
    if (!q) return all;
    return all.filter((r) => r.shortCode.toLowerCase().includes(q) || r.content.toLowerCase().includes(q));
  });

  constructor() {
    void this.service.load();
  }

  openCreate(): void {
    this.editing.set(null);
    this.shortCode.set('');
    this.content.set('');
    this.formOpen.set(true);
  }

  openEdit(response: CannedResponse): void {
    this.editing.set(response);
    this.shortCode.set(response.shortCode);
    this.content.set(response.content);
    this.formOpen.set(true);
  }

  close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.busy.set(true);

    const code = this.shortCode().trim();
    const body = this.content().trim();
    const current = this.editing();
    const ok = current
      ? await this.service.update(current.id, code, body)
      : await this.service.create(code, body);

    this.busy.set(false);
    if (ok) this.close();
  }

  async confirmDelete(): Promise<void> {
    const response = this.confirmingDelete();
    if (!response) return;
    this.busy.set(true);
    const ok = await this.service.remove(response.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }
}
