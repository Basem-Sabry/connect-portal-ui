import { Component, computed, inject, signal } from '@angular/core';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { AgentFormModal } from './agent-form-modal';
import { Agent } from '../../../core/models/agent.model';
import { fullDateTime } from '../../../core/util/time.util';
import { Table } from '../../../shared/ui/table/table';
import { Badge } from '../../../shared/ui/badge/badge';
import { RowMenu } from '../../../shared/ui/row-menu/row-menu';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-agents-list',
  imports: [Avatar, AgentFormModal, Table, Badge, RowMenu, Modal],
  templateUrl: './agents-list.html',
})
export class AgentsList {
  protected readonly agentsService = inject(AgentsService);
  protected readonly inboxesService = inject(InboxesService);

  protected readonly formOpen = signal(false);
  protected readonly editingAgent = signal<Agent | null>(null);
  protected readonly busyAgentId = signal<number | null>(null);
  protected readonly confirmingDeactivate = signal<Agent | null>(null);
  protected readonly fullDateTime = fullDateTime;

  protected readonly agents = computed(() =>
    [...this.agentsService.agents()].sort((a, b) => (a.status === b.status ? 0 : a.status === 'inactive' ? 1 : -1)),
  );

  inboxNames(agent: Agent): string {
    return agent.inboxIds
      .map((id) => this.inboxesService.getById(id)?.name)
      .filter(Boolean)
      .join(', ');
  }

  openCreate(): void {
    this.editingAgent.set(null);
    this.formOpen.set(true);
  }

  openEdit(agent: Agent): void {
    this.editingAgent.set(agent);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
  }

  async deactivate(agent: Agent): Promise<void> {
    this.busyAgentId.set(agent.id);
    await this.agentsService.deactivateAgent(agent.id);
    this.busyAgentId.set(null);
    this.confirmingDeactivate.set(null);
  }

  async reactivate(agent: Agent): Promise<void> {
    this.busyAgentId.set(agent.id);
    await this.agentsService.reactivateAgent(agent.id);
    this.busyAgentId.set(null);
  }
}
