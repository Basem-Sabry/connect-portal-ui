import { Component, computed, inject, signal } from '@angular/core';
import {
  AUTOMATION_EVENTS,
  ActionDef,
  AutomationAction,
  AutomationCondition,
  AutomationEvent,
  AutomationRule,
  AutomationsService,
  BOOLEAN_VALUES,
  CONVERSATION_PRIORITIES,
  CONVERSATION_STATUSES,
  ConditionDef,
  FILTER_OPERATOR_LABELS,
  FilterOperator,
  MESSAGE_TYPES,
  VALUELESS_OPERATORS,
  actionDef,
  conditionDef,
  eventDef,
} from '../../../core/services/automations.service';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { LabelsService } from '../../../core/services/labels.service';
import { TeamsService } from '../../../core/services/teams.service';
import { Modal } from '../../../shared/ui/modal/modal';

/** One option in a value picker, whatever the underlying source. */
interface Choice {
  value: string;
  label: string;
}

@Component({
  selector: 'app-automations-settings',
  imports: [Modal],
  templateUrl: './automations-settings.html',
  host: { class: 'block' },
})
export class AutomationsSettings {
  protected readonly automationsService = inject(AutomationsService);
  private readonly agentsService = inject(AgentsService);
  private readonly teamsService = inject(TeamsService);
  private readonly labelsService = inject(LabelsService);
  private readonly inboxesService = inject(InboxesService);

  protected readonly EVENTS = AUTOMATION_EVENTS;
  protected readonly OPERATOR_LABELS = FILTER_OPERATOR_LABELS;

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<AutomationRule | null>(null);
  protected readonly confirmingDelete = signal<AutomationRule | null>(null);
  protected readonly busy = signal(false);

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly eventName = signal<AutomationEvent>('conversation_created');
  protected readonly active = signal(true);
  protected readonly conditions = signal<AutomationCondition[]>([]);
  protected readonly actions = signal<AutomationAction[]>([]);

  constructor() {
    void this.automationsService.load();
    // Every picker in the form reads one of these, and they are all root-scoped singletons that
    // no-op when already loaded, so warming them here costs nothing and avoids an empty select
    // on first open.
    void this.agentsService.load();
    void this.teamsService.load();
    void this.labelsService.load();
    void this.inboxesService.load();
  }

  // ---- catalogue lookups ------------------------------------------------------------------

  protected readonly availableConditions = computed(() => eventDef(this.eventName())?.conditions ?? []);
  protected readonly availableActions = computed(() => eventDef(this.eventName())?.actions ?? []);

  protected conditionDefFor(key: string): ConditionDef | undefined {
    return conditionDef(this.eventName(), key);
  }

  protected actionDefFor(key: string): ActionDef | undefined {
    return actionDef(this.eventName(), key);
  }

  protected operatorsFor(key: string): FilterOperator[] {
    return this.conditionDefFor(key)?.operators ?? [];
  }

  protected takesValue(operator: FilterOperator): boolean {
    return !VALUELESS_OPERATORS.includes(operator);
  }

  protected eventLabel(event: AutomationEvent): string {
    return eventDef(event)?.label ?? event;
  }

  /** Human text for a saved rule's condition, used on the list rows. */
  protected describeCondition(rule: AutomationRule, condition: AutomationCondition): string {
    const def = conditionDef(rule.eventName, condition.attributeKey);
    const attribute = def?.label ?? condition.attributeKey;
    const operator = (FILTER_OPERATOR_LABELS[condition.filterOperator] ?? condition.filterOperator).toLowerCase();
    if (!this.takesValue(condition.filterOperator)) return `${attribute} ${operator}`;

    const values = condition.values.map((value) => this.displayValue(condition.attributeKey, value));
    return `${attribute} ${operator} ${values.join(', ')}`;
  }

  protected describeAction(rule: AutomationRule, action: AutomationAction): string {
    return actionDef(rule.eventName, action.actionName)?.label ?? action.actionName;
  }

  /** Turn a stored id back into a name, so a list row does not read "Assignee equal to 7". */
  private displayValue(attributeKey: string, value: string): string {
    const match = this.choicesFor(attributeKey).find((choice) => choice.value === value);
    return match?.label ?? value;
  }

  // ---- value sources ----------------------------------------------------------------------

  /**
   * Options for a condition's value field.
   *
   * Agents are keyed by `chatwootUserId`, not by the id this app uses internally: the rule is
   * evaluated inside Chatwoot, which has never heard of the gateway's own agent ids. An agent
   * still being provisioned has no Chatwoot id yet, so it is left out rather than offered as a
   * choice that would silently never match.
   */
  protected choicesFor(attributeKey: string): Choice[] {
    switch (attributeKey) {
      case 'status':
        return CONVERSATION_STATUSES.map((value) => ({ value, label: titleCase(value) }));
      case 'priority':
        return CONVERSATION_PRIORITIES.map((value) => ({ value, label: titleCase(value) }));
      case 'message_type':
        return MESSAGE_TYPES.map((value) => ({ value, label: titleCase(value) }));
      case 'private_note':
        return BOOLEAN_VALUES.map((value) => ({ value, label: value === 'true' ? 'Yes' : 'No' }));
      case 'inbox_id':
        return this.inboxesService.inboxes().map((inbox) => ({ value: String(inbox.id), label: inbox.name }));
      case 'team_id':
        return this.teamsService.teams().map((team) => ({ value: String(team.id), label: team.name }));
      case 'labels':
        return this.labelsService.labels().map((label) => ({ value: label.title, label: label.title }));
      case 'assignee_id':
        return this.agentChoices();
      default:
        return [];
    }
  }

  protected agentChoices(): Choice[] {
    return this.agentsService
      .agents()
      .filter((agent) => agent.chatwootUserId !== null)
      .map((agent) => ({ value: String(agent.chatwootUserId), label: agent.name }));
  }

  protected teamChoices(): Choice[] {
    return this.teamsService.teams().map((team) => ({ value: String(team.id), label: team.name }));
  }

  protected labelChoices(): Choice[] {
    return this.labelsService.labels().map((label) => ({ value: label.title, label: label.title }));
  }

  // ---- condition editing ------------------------------------------------------------------

  addCondition(): void {
    const first = this.availableConditions()[0];
    if (!first) return;
    this.conditions.update((list) => [
      ...list,
      {
        attributeKey: first.key,
        filterOperator: first.operators[0],
        values: [],
        queryOperator: list.length === 0 ? null : 'and',
      },
    ]);
    this.normaliseOperators();
  }

  removeCondition(index: number): void {
    this.conditions.update((list) => list.filter((_, i) => i !== index));
    this.normaliseOperators();
  }

  setConditionAttribute(index: number, key: string): void {
    const def = conditionDef(this.eventName(), key);
    if (!def) return;
    this.conditions.update((list) =>
      list.map((condition, i) =>
        // Operator and values belong to the old attribute; carrying them over would produce a
        // combination the server rejects, so both reset with the attribute.
        i === index ? { ...condition, attributeKey: key, filterOperator: def.operators[0], values: [] } : condition,
      ),
    );
  }

  setConditionOperator(index: number, operator: FilterOperator): void {
    this.conditions.update((list) =>
      list.map((condition, i) =>
        i === index
          ? { ...condition, filterOperator: operator, values: this.takesValue(operator) ? condition.values : [] }
          : condition,
      ),
    );
  }

  setConditionValues(index: number, values: string[]): void {
    this.conditions.update((list) =>
      list.map((condition, i) => (i === index ? { ...condition, values } : condition)),
    );
  }

  setConditionText(index: number, raw: string): void {
    // multi_text is comma-separated in Chatwoot; plain_text is a single value. Both land in the
    // same array, so splitting on comma covers each.
    const values = raw.split(',').map((part) => part.trim()).filter(Boolean);
    this.setConditionValues(index, values);
  }

  conditionText(condition: AutomationCondition): string {
    return condition.values.join(', ');
  }

  setQueryOperator(index: number, operator: 'and' | 'or'): void {
    this.conditions.update((list) =>
      list.map((condition, i) => (i === index ? { ...condition, queryOperator: operator } : condition)),
    );
  }

  /** Keep exactly one null operator - on the last condition - which is what the server demands. */
  private normaliseOperators(): void {
    this.conditions.update((list) =>
      list.map((condition, i) => ({
        ...condition,
        queryOperator: i === list.length - 1 ? null : (condition.queryOperator ?? 'and'),
      })),
    );
  }

  toggleMultiValue(index: number, value: string, checked: boolean): void {
    const current = this.conditions()[index];
    if (!current) return;
    const values = checked
      ? [...current.values, value]
      : current.values.filter((existing) => existing !== value);
    this.setConditionValues(index, values);
  }

  isValueSelected(condition: AutomationCondition, value: string): boolean {
    return condition.values.includes(value);
  }

  // ---- action editing ---------------------------------------------------------------------

  addAction(): void {
    const first = this.availableActions()[0];
    if (!first) return;
    this.actions.update((list) => [...list, { actionName: first.key, actionParams: [] }]);
  }

  removeAction(index: number): void {
    this.actions.update((list) => list.filter((_, i) => i !== index));
  }

  setActionName(index: number, key: string): void {
    this.actions.update((list) =>
      // Params are shaped by the action, so they cannot survive a change of action.
      list.map((action, i) => (i === index ? { actionName: key, actionParams: [] } : action)),
    );
  }

  /** Single-value params. Stored as a one-element array because every handler reads `[0]`. */
  setActionParam(index: number, value: string): void {
    this.actions.update((list) =>
      list.map((action, i) => (i === index ? { ...action, actionParams: value ? [value] : [] } : action)),
    );
  }

  setActionParams(index: number, values: string[]): void {
    this.actions.update((list) =>
      list.map((action, i) => (i === index ? { ...action, actionParams: values } : action)),
    );
  }

  toggleActionParam(index: number, value: string, checked: boolean): void {
    const current = this.actions()[index];
    if (!current) return;
    const values = (current.actionParams as string[]).map(String);
    const next = checked ? [...values, value] : values.filter((existing) => existing !== value);
    this.setActionParams(index, next);
  }

  isActionParamSelected(action: AutomationAction, value: string): boolean {
    return (action.actionParams as unknown[]).map(String).includes(value);
  }

  actionParamText(action: AutomationAction): string {
    const first = action.actionParams[0];
    return typeof first === 'string' || typeof first === 'number' ? String(first) : '';
  }

  /**
   * `send_email_to_team` is the one action whose param is an object rather than a scalar:
   * `[{ team_ids: [...], message: "..." }]`.
   */
  emailTeamIds(action: AutomationAction): string[] {
    const first = action.actionParams[0] as { team_ids?: unknown[] } | undefined;
    return Array.isArray(first?.team_ids) ? first.team_ids.map(String) : [];
  }

  emailTeamMessage(action: AutomationAction): string {
    const first = action.actionParams[0] as { message?: unknown } | undefined;
    return first?.message == null ? '' : String(first.message);
  }

  setEmailTeam(index: number, teamIds: string[], message: string): void {
    this.actions.update((list) =>
      list.map((action, i) =>
        i === index
          ? { ...action, actionParams: [{ team_ids: teamIds.map(Number), message }] }
          : action,
      ),
    );
  }

  toggleEmailTeam(index: number, teamId: string, checked: boolean): void {
    const action = this.actions()[index];
    if (!action) return;
    const current = this.emailTeamIds(action);
    const next = checked ? [...current, teamId] : current.filter((id) => id !== teamId);
    this.setEmailTeam(index, next, this.emailTeamMessage(action));
  }

  setEmailTeamMessage(index: number, message: string): void {
    const action = this.actions()[index];
    if (!action) return;
    this.setEmailTeam(index, this.emailTeamIds(action), message);
  }

  // ---- form lifecycle ---------------------------------------------------------------------

  setEvent(event: AutomationEvent): void {
    if (event === this.eventName()) return;
    this.eventName.set(event);
    // Conditions and actions are per-event: keeping them would offer attributes this event does
    // not support, which the server rejects with a message that does not say which one.
    this.conditions.set([]);
    this.actions.set([]);
  }

  openCreate(): void {
    this.editing.set(null);
    this.name.set('');
    this.description.set('');
    this.eventName.set('conversation_created');
    this.active.set(true);
    this.conditions.set([]);
    this.actions.set([]);
    this.formOpen.set(true);
    this.addCondition();
    this.addAction();
  }

  openEdit(rule: AutomationRule): void {
    this.editing.set(rule);
    this.name.set(rule.name);
    this.description.set(rule.description);
    this.eventName.set(rule.eventName);
    this.active.set(rule.active);
    // Copied, not referenced, so cancelling leaves the loaded rule untouched.
    this.conditions.set(rule.conditions.map((condition) => ({ ...condition, values: [...condition.values] })));
    this.actions.set(rule.actions.map((action) => ({ ...action, actionParams: [...action.actionParams] })));
    this.formOpen.set(true);
  }

  close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  protected readonly canSave = computed(
    () => this.name().trim().length > 0 && this.conditions().length > 0 && this.actions().length > 0,
  );

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.busy.set(true);

    const input = {
      name: this.name(),
      description: this.description(),
      eventName: this.eventName(),
      active: this.active(),
      conditions: this.conditions(),
      actions: this.actions(),
    };

    const current = this.editing();
    const ok = current
      ? await this.automationsService.update(current.id, input)
      : await this.automationsService.create(input);

    this.busy.set(false);
    if (ok) this.close();
  }

  async toggleActive(rule: AutomationRule): Promise<void> {
    await this.automationsService.setActive(rule.id, !rule.active);
  }

  async cloneRule(rule: AutomationRule): Promise<void> {
    this.busy.set(true);
    await this.automationsService.clone(rule.id);
    this.busy.set(false);
  }

  async confirmDelete(): Promise<void> {
    const rule = this.confirmingDelete();
    if (!rule) return;
    this.busy.set(true);
    const ok = await this.automationsService.remove(rule.id);
    this.busy.set(false);
    if (ok) this.confirmingDelete.set(null);
  }
}

const titleCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
