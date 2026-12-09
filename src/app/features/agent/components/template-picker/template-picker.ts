import { Component, computed, inject, output, signal } from '@angular/core';
import { Modal } from '../../../../shared/ui/modal/modal';
import { TemplatesService } from '../../../../core/services/templates.service';
import { WhatsAppTemplate } from '../../../../core/models/template.model';

export interface TemplateSendPayload {
  template: WhatsAppTemplate;
  variables: string[];
  renderedBody: string;
}

@Component({
  selector: 'app-template-picker',
  imports: [Modal],
  templateUrl: './template-picker.html',
})
export class TemplatePicker {
  private readonly templatesService = inject(TemplatesService);

  readonly dismiss = output<void>();
  readonly send = output<TemplateSendPayload>();

  protected readonly templates = this.templatesService.templates;
  protected readonly selected = signal<WhatsAppTemplate | null>(null);
  protected readonly variables = signal<string[]>([]);

  protected readonly preview = computed(() => {
    const template = this.selected();
    if (!template) return '';
    return template.variables.reduce<string>(
      (text, _label, index) => text.replace(`{{${index + 1}}}`, this.variables()[index]?.trim() || `{{${index + 1}}}`),
      template.body,
    );
  });

  protected readonly canSend = computed(() => {
    const template = this.selected();
    if (!template) return false;
    return this.variables().length === template.variables.length && this.variables().every((v) => v.trim().length > 0);
  });

  choose(template: WhatsAppTemplate): void {
    this.selected.set(template);
    this.variables.set(template.variables.map(() => ''));
  }

  back(): void {
    this.selected.set(null);
  }

  setVariable(index: number, value: string): void {
    this.variables.update((list) => list.map((v, i) => (i === index ? value : v)));
  }

  confirmSend(): void {
    const template = this.selected();
    if (!template || !this.canSend()) return;
    this.send.emit({ template, variables: this.variables(), renderedBody: this.preview() });
  }
}
