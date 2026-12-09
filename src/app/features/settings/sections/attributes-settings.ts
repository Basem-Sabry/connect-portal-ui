import { Component, computed, inject, signal } from '@angular/core';
import {
  AttributeDisplayType,
  AttributeModel,
  CustomAttribute,
  CustomAttributesService,
  DISPLAY_TYPES,
} from '../../../core/services/custom-attributes.service';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-attributes-settings',
  imports: [Modal],
  templateUrl: './attributes-settings.html',
  host: { class: 'block' },
})
export class AttributesSettings {
  protected readonly service = inject(CustomAttributesService);
  protected readonly DISPLAY_TYPES = DISPLAY_TYPES;

  /** Which record's attributes are on screen. Chatwoot splits these the same way. */
  protected readonly model = signal<AttributeModel>('conversation_attribute');

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<CustomAttribute | null>(null);
  protected readonly confirmingDelete = signal<CustomAttribute | null>(null);
  protected readonly busy = signal(false);

  protected readonly displayName = signal('');
  protected readonly description = signal('');
  protected readonly key = signal('');
  protected readonly displayType = signal<AttributeDisplayType>('text');
  /** Held as one newline-separated string; the service splits it. */
  protected readonly valuesText = signal('');
  /** True once the key has been typed by hand, so it stops tracking the display name. */
  private readonly keyEdited = signal(false);

  protected readonly shown = computed(() =>
    this.service.attributes().filter((a) => a.model === this.model()),
  );

  protected readonly counts = computed(() => {
    const all = this.service.attributes();
    return {
      conversation_attribute: all.filter((a) => a.model === 'conversation_attribute').length,
      contact_attribute: all.filter((a) => a.model === 'contact_attribute').length,
    };
  });

  protected readonly keyError = computed(() =>
    CustomAttributesService.keyConflict(this.key().trim(), this.model()),
  );

  protected readonly canSave = computed(() => !!this.displayName().trim() && this.keyError() === null);

  protected readonly isList = computed(() => this.displayType() === 'list');

  constructor() {
    void this.service.load();
  }

  typeLabel(type: AttributeDisplayType): string {
    return DISPLAY_TYPES.find((t) => t.value === type)?.label ?? type;
  }

  /** The key follows the display name until someone edits it directly. */
  onDisplayNameInput(value: string): void {
    this.displayName.set(value);
    if (!this.keyEdited() && !this.editing()) {
      this.key.set(CustomAttributesService.keyFrom(value));
    }
  }

  onKeyInput(value: string): void {
    this.keyEdited.set(true);
    this.key.set(value);
  }

  openCreate(): void {
    this.editing.set(null);
    this.keyEdited.set(false);
    this.displayName.set('');
    this.description.set('');
    this.key.set('');
    this.displayType.set('text');
    this.valuesText.set('');
    this.formOpen.set(true);
  }

  openEdit(attribute: CustomAttribute): void {
    this.editing.set(attribute);
    this.keyEdited.set(true);
    this.displayName.set(attribute.displayName);
    this.description.set(attribute.description);
    this.key.set(attribute.key);
    this.displayType.set(attribute.displayType);
    this.valuesText.set(attribute.values.join('\n'));
    this.formOpen.set(true);
  }

  close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.busy.set(true);

    const input = {
      displayName: this.displayName(),
      description: this.description(),
      key: this.key().trim(),
      displayType: this.displayType(),
      model: this.model(),
      values: this.valuesText().split('\n').map((v) => v.trim()).filter(Boolean),
    };

    const current = this.editing();
    const ok = current
      ? await this.service.update(current.id, input)
      : await this.service.create(input);

    this.busy.set(false);
    if (ok) this.close();
  }

  async confirmDelete(): Promise<void> {
    const attribute = this.confirmingDelete();
    if (!attribute) return;
    this.busy.set(true);
    const ok = await this.service.remove(attribute.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }
}
