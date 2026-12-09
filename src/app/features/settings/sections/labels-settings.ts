import { Component, computed, inject, signal } from '@angular/core';
import { LABEL_COLORS, Label, LabelsService } from '../../../core/services/labels.service';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-labels-settings',
  imports: [Modal],
  templateUrl: './labels-settings.html',
  host: { class: 'block' },
})
export class LabelsSettings {
  protected readonly labelsService = inject(LabelsService);
  protected readonly COLORS = LABEL_COLORS;

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Label | null>(null);
  protected readonly confirmingDelete = signal<Label | null>(null);
  protected readonly busy = signal(false);

  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly color = signal(LABEL_COLORS[0]);
  protected readonly showOnSidebar = signal(true);

  /** The title as Chatwoot will store it, shown live so the slugging is never a surprise. */
  protected readonly slug = computed(() => LabelsService.slugify(this.title()));

  constructor() {
    void this.labelsService.load();
  }

  openCreate(): void {
    this.editing.set(null);
    this.title.set('');
    this.description.set('');
    this.color.set(LABEL_COLORS[Math.floor(Math.random() * LABEL_COLORS.length)]);
    this.showOnSidebar.set(true);
    this.formOpen.set(true);
  }

  openEdit(label: Label): void {
    this.editing.set(label);
    this.title.set(label.title);
    this.description.set(label.description);
    this.color.set(label.color);
    this.showOnSidebar.set(label.showOnSidebar);
    this.formOpen.set(true);
  }

  close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  async save(): Promise<void> {
    if (!this.slug()) return;
    this.busy.set(true);

    const input = {
      title: this.title(),
      description: this.description().trim(),
      color: this.color(),
      showOnSidebar: this.showOnSidebar(),
    };

    const current = this.editing();
    const ok = current
      ? await this.labelsService.update(current.id, input)
      : await this.labelsService.create(input);

    this.busy.set(false);
    if (ok) this.close();
  }

  async confirmDelete(): Promise<void> {
    const label = this.confirmingDelete();
    if (!label) return;
    this.busy.set(true);
    const ok = await this.labelsService.remove(label.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }
}
