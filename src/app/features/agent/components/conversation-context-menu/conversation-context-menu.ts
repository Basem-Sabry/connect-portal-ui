import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Conversation, ConversationPriority } from '../../../../core/models/conversation.model';
import { ConversationsService } from '../../../../core/services/conversations.service';
import { AgentsService } from '../../../../core/services/agents.service';
import { TeamsService } from '../../../../core/services/teams.service';
import { LabelsService } from '../../../../core/services/labels.service';
import { Avatar } from '../../../../shared/ui/avatar/avatar';

type Submenu = 'label' | 'agent' | 'team' | 'priority';

const PRIORITIES: { value: ConversationPriority | null; label: string; dot: string }[] = [
  { value: 'urgent', label: 'Urgent', dot: 'bg-danger-500' },
  { value: 'high', label: 'High', dot: 'bg-warn-500' },
  { value: 'medium', label: 'Medium', dot: 'bg-accent-500' },
  { value: 'low', label: 'Low', dot: 'bg-ink-300' },
  { value: null, label: 'None', dot: 'bg-transparent ring-1 ring-ink-200' },
];

/**
 * The right-click menu on a conversation row, following Chatwoot's.
 *
 * Every entry except delete opens a submenu on hover. The submenus are rendered next to the
 * parent row rather than nested inside it, so a long list of agents or labels can scroll on its
 * own without stretching the menu.
 */
@Component({
  selector: 'app-conversation-context-menu',
  imports: [Avatar],
  templateUrl: './conversation-context-menu.html',
})
export class ConversationContextMenu {
  readonly conversation = input.required<Conversation>();
  /** Viewport coordinates of the click; the menu flips when it would overflow. */
  readonly x = input.required<number>();
  readonly y = input.required<number>();

  readonly dismiss = output<void>();
  readonly requestDelete = output<Conversation>();

  private readonly conversations = inject(ConversationsService);
  protected readonly agentsService = inject(AgentsService);
  protected readonly teamsService = inject(TeamsService);
  protected readonly labelsService = inject(LabelsService);

  protected readonly PRIORITIES = PRIORITIES;
  protected readonly open = signal<Submenu | null>(null);

  /** Menu geometry, kept here so the template stays declarative. */
  private readonly MENU_WIDTH = 224;
  private readonly MENU_HEIGHT = 230;
  private readonly SUB_WIDTH = 240;

  protected readonly left = computed(() =>
    // Flip to the left of the pointer when the menu would run off the right edge.
    Math.max(8, Math.min(this.x(), window.innerWidth - this.MENU_WIDTH - this.SUB_WIDTH - 16)),
  );
  protected readonly top = computed(() =>
    Math.max(8, Math.min(this.y(), window.innerHeight - this.MENU_HEIGHT - 8)),
  );

  protected readonly activeAgents = computed(() =>
    this.agentsService.agents().filter((a) => a.status === 'active'),
  );

  constructor() {
    // Labels and teams are rarely loaded by the inbox itself; both are idempotent.
    void this.labelsService.load();
    void this.teamsService.load();
  }

  protected hasLabel(title: string): boolean {
    return this.conversation().labels.includes(title);
  }

  protected priorityLabel(): string {
    const current = this.conversation().priority;
    return PRIORITIES.find((p) => p.value === current)?.label ?? 'None';
  }

  protected assigneeName(): string {
    const id = this.conversation().assigneeId;
    if (id === null) return 'Unassigned';
    return this.agentsService.getById(id)?.name ?? 'Unknown';
  }

  protected teamName(): string {
    const id = this.conversation().teamId;
    if (id === null) return 'No team';
    return this.teamsService.teams().find((t) => t.id === id)?.name ?? 'Unknown';
  }

  // ---------------------------------------------------------------- actions

  /** Labels are replaced wholesale, so a toggle sends the resulting full set. */
  async toggleLabel(title: string): Promise<void> {
    const current = this.conversation().labels;
    const next = current.includes(title) ? current.filter((l) => l !== title) : [...current, title];
    await this.conversations.setLabels(this.conversation().id, next);
  }

  async assignAgent(agentId: number | null, agentName: string | null): Promise<void> {
    const me = this.agentsService.getById(this.conversation().assigneeId ?? -1);
    this.conversations.assign(this.conversation().id, agentId, me?.name ?? '', agentName);
    this.dismiss.emit();
  }

  async assignTeam(teamId: number | null): Promise<void> {
    await this.conversations.assignTeam(this.conversation().id, teamId);
    this.dismiss.emit();
  }

  async setPriority(priority: ConversationPriority | null): Promise<void> {
    await this.conversations.setPriority(this.conversation().id, priority);
    this.dismiss.emit();
  }

  askDelete(): void {
    this.requestDelete.emit(this.conversation());
  }
}
