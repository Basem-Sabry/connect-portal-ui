import { Component, computed, inject, signal } from '@angular/core';
import { Team, TeamsService } from '../../../core/services/teams.service';
import { AgentsService } from '../../../core/services/agents.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { Modal } from '../../../shared/ui/modal/modal';

@Component({
  selector: 'app-teams-settings',
  imports: [Avatar, Modal],
  templateUrl: './teams-settings.html',
  host: { class: 'block' },
})
export class TeamsSettings {
  protected readonly teamsService = inject(TeamsService);
  protected readonly agentsService = inject(AgentsService);

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Team | null>(null);
  protected readonly confirmingDelete = signal<Team | null>(null);
  protected readonly managingMembers = signal<Team | null>(null);
  protected readonly busy = signal(false);

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly allowAutoAssign = signal(true);

  /** Selection while the member dialog is open; committed in one PATCH on save. */
  protected readonly selectedMemberIds = signal<number[]>([]);

  protected readonly canSave = computed(() => !!this.name().trim());

  /** Only agents who can actually sign in are offerable. */
  protected readonly assignableAgents = computed(() =>
    this.agentsService.agents().filter((a) => a.status === 'active'),
  );

  constructor() {
    void this.teamsService.load();
  }

  memberCount(team: Team): number | null {
    return team.memberIds?.length ?? null;
  }

  openCreate(): void {
    this.editing.set(null);
    this.name.set('');
    this.description.set('');
    this.allowAutoAssign.set(true);
    this.formOpen.set(true);
  }

  openEdit(team: Team): void {
    this.editing.set(team);
    this.name.set(team.name);
    this.description.set(team.description);
    this.allowAutoAssign.set(team.allowAutoAssign);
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
      name: this.name(),
      description: this.description(),
      allowAutoAssign: this.allowAutoAssign(),
    };

    const current = this.editing();
    const ok = current
      ? await this.teamsService.update(current.id, input)
      : (await this.teamsService.create(input)) !== null;

    this.busy.set(false);
    if (ok) this.close();
  }

  async openMembers(team: Team): Promise<void> {
    this.managingMembers.set(team);
    // Always refetch: membership can change from Chatwoot's own dashboard between visits.
    const ids = await this.teamsService.loadMembers(team.id);
    this.selectedMemberIds.set(ids);
  }

  toggleMember(agentId: number): void {
    this.selectedMemberIds.update((ids) =>
      ids.includes(agentId) ? ids.filter((id) => id !== agentId) : [...ids, agentId],
    );
  }

  isMember(agentId: number): boolean {
    return this.selectedMemberIds().includes(agentId);
  }

  async saveMembers(): Promise<void> {
    const team = this.managingMembers();
    if (!team) return;
    this.busy.set(true);
    const ok = await this.teamsService.setMembers(team.id, this.selectedMemberIds());
    this.busy.set(false);
    if (ok) this.managingMembers.set(null);
  }

  async confirmDelete(): Promise<void> {
    const team = this.confirmingDelete();
    if (!team) return;
    this.busy.set(true);
    const ok = await this.teamsService.remove(team.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }
}
