import { Component, inject, OnInit, computed, input, output, signal } from '@angular/core';
import { Modal } from '../../../shared/ui/modal/modal';
import { AgentsService, ProvisioningStep } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { Agent, AgentRole } from '../../../core/models/agent.model';

const ROLE_OPTIONS: { value: AgentRole; label: string; description: string }[] = [
  { value: 'inbox-agent', label: 'Agent', description: 'Handles assigned conversations' },
  { value: 'inbox-supervisor', label: 'Supervisor', description: 'Can reassign and oversee any conversation' },
  { value: 'inbox-admin', label: 'Admin', description: 'Manages agents, inboxes and settings' },
];

@Component({
  selector: 'app-agent-form-modal',
  imports: [Modal],
  templateUrl: './agent-form-modal.html',
})
export class AgentFormModal implements OnInit {
  private readonly agentsService = inject(AgentsService);
  protected readonly inboxesService = inject(InboxesService);

  readonly editingAgent = input<Agent | null>(null);
  readonly dismiss = output<void>();

  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly role = signal<AgentRole>('inbox-agent');
  protected readonly inboxIds = signal<number[]>([]);
  protected readonly submitting = signal(false);
  protected readonly steps = signal<ProvisioningStep[]>([]);
  protected readonly done = signal(false);

  protected readonly isEdit = computed(() => this.editingAgent() !== null);
  protected readonly canSubmit = computed(() => this.name().trim().length > 1 && this.email().trim().includes('@') && this.inboxIds().length > 0);

  ngOnInit(): void {
    const agent = this.editingAgent();
    if (agent) {
      this.name.set(agent.name);
      this.email.set(agent.email);
      this.role.set(agent.role);
      this.inboxIds.set([...agent.inboxIds]);
    }
  }

  toggleInbox(id: number): void {
    this.inboxIds.update((list) => (list.includes(id) ? list.filter((i) => i !== id) : [...list, id]));
  }

  async submit(): Promise<void> {
    if (!this.canSubmit() || this.submitting()) return;

    const agent = this.editingAgent();
    if (agent) {
      this.agentsService.updateAgent(agent.id, {
        name: this.name().trim(),
        email: this.email().trim(),
        role: this.role(),
        inboxIds: this.inboxIds(),
      });
      this.dismiss.emit();
      return;
    }

    this.submitting.set(true);
    this.steps.set([]);
    await this.agentsService.provisionAgent(
      { name: this.name().trim(), email: this.email().trim(), role: this.role(), inboxIds: this.inboxIds() },
      (step) => this.steps.update((list) => (list.some((s) => s.label === step.label) ? list.map((s) => (s.label === step.label ? step : s)) : [...list, step])),
    );
    this.submitting.set(false);
    this.done.set(true);
  }
}
