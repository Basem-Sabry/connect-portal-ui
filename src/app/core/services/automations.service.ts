import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

/** The five events Chatwoot's automation listener actually handles. */
export type AutomationEvent =
  | 'conversation_created'
  | 'conversation_updated'
  | 'conversation_opened'
  | 'conversation_resolved'
  | 'message_created';

export type FilterOperator =
  | 'equal_to'
  | 'not_equal_to'
  | 'contains'
  | 'does_not_contain'
  | 'starts_with'
  | 'is_present'
  | 'is_not_present';

/** How a condition's values are collected. Mirrors Chatwoot's own `inputType`. */
export type ConditionInput = 'plain_text' | 'multi_text' | 'search_select' | 'multi_select';

export interface AutomationCondition {
  attributeKey: string;
  filterOperator: FilterOperator;
  values: string[];
  /**
   * Joins this condition to the NEXT one, so the last condition carries null.
   *
   * The server allows at most one condition with a null operator, which is what makes this a
   * "join to the next" field rather than a per-condition setting.
   */
  queryOperator: 'and' | 'or' | null;
}

export interface AutomationAction {
  actionName: string;
  /** Always an array - see {@link AutomationsService} for why, even for single values. */
  actionParams: unknown[];
}

export interface AutomationRule {
  id: number;
  name: string;
  description: string;
  eventName: AutomationEvent;
  active: boolean;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  /** Epoch SECONDS, not a date string - Chatwoot serialises this one as `created_on`. */
  createdOn: number;
}

export interface AutomationRuleInput {
  name: string;
  description: string;
  eventName: AutomationEvent;
  active: boolean;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

export interface ConditionDef {
  key: string;
  label: string;
  input: ConditionInput;
  operators: FilterOperator[];
}

export type ActionParamKind =
  | 'none'
  | 'agent'
  | 'team'
  | 'labels'
  | 'text'
  | 'url'
  | 'emails'
  | 'team_message';

export interface ActionDef {
  key: string;
  label: string;
  kind: ActionParamKind;
  hint?: string;
}

export interface EventDef {
  value: AutomationEvent;
  label: string;
  description: string;
  conditions: ConditionDef[];
  actions: ActionDef[];
}

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  equal_to: 'Equal to',
  not_equal_to: 'Not equal to',
  contains: 'Contains',
  does_not_contain: 'Does not contain',
  starts_with: 'Starts with',
  is_present: 'Is present',
  is_not_present: 'Is not present',
};

/** Operators that take no value at all - the field is hidden for these. */
export const VALUELESS_OPERATORS: FilterOperator[] = ['is_present', 'is_not_present'];

// Chatwoot groups operators into fixed sets and reuses them across attributes; these are those
// sets, named for what they contain rather than by its OPERATOR_TYPES_n numbering.
const OPS_EQUALITY: FilterOperator[] = ['equal_to', 'not_equal_to'];
const OPS_TEXT: FilterOperator[] = ['equal_to', 'not_equal_to', 'contains', 'does_not_contain'];
const OPS_PRESENCE: FilterOperator[] = ['equal_to', 'not_equal_to', 'is_present', 'is_not_present'];
const OPS_PHONE: FilterOperator[] = [...OPS_TEXT, 'starts_with'];

/**
 * Every condition Chatwoot offers, keyed by attribute.
 *
 * Defined once and referenced per event, because the same attribute keeps the same input type
 * and the same operators wherever it appears - only the SET of attributes changes by event.
 */
const CONDITIONS: Record<string, ConditionDef> = {
  status: { key: 'status', label: 'Status', input: 'multi_select', operators: OPS_EQUALITY },
  priority: { key: 'priority', label: 'Priority', input: 'multi_select', operators: OPS_EQUALITY },
  inbox_id: { key: 'inbox_id', label: 'Inbox', input: 'multi_select', operators: OPS_EQUALITY },
  labels: { key: 'labels', label: 'Labels', input: 'multi_select', operators: OPS_PRESENCE },
  assignee_id: { key: 'assignee_id', label: 'Assignee', input: 'search_select', operators: OPS_PRESENCE },
  team_id: { key: 'team_id', label: 'Team', input: 'search_select', operators: OPS_PRESENCE },
  message_type: { key: 'message_type', label: 'Message type', input: 'search_select', operators: OPS_EQUALITY },
  private_note: { key: 'private_note', label: 'Private note', input: 'search_select', operators: OPS_EQUALITY },
  content: { key: 'content', label: 'Message contains', input: 'multi_text', operators: OPS_TEXT },
  email: { key: 'email', label: 'Email', input: 'plain_text', operators: OPS_TEXT },
  mail_subject: { key: 'mail_subject', label: 'Mail subject', input: 'plain_text', operators: OPS_TEXT },
  phone_number: { key: 'phone_number', label: 'Phone number', input: 'plain_text', operators: OPS_PHONE },
  company_name: { key: 'company_name', label: 'Company name', input: 'plain_text', operators: OPS_TEXT },
  referer: { key: 'referer', label: 'Referer link', input: 'plain_text', operators: OPS_TEXT },
  country_code: { key: 'country_code', label: 'Country code', input: 'plain_text', operators: OPS_EQUALITY },
  browser_language: { key: 'browser_language', label: 'Browser language', input: 'plain_text', operators: OPS_EQUALITY },
  conversation_language: {
    key: 'conversation_language',
    label: 'Conversation language',
    input: 'plain_text',
    operators: OPS_EQUALITY,
  },
};

/**
 * Every action Chatwoot offers, keyed by name.
 *
 * `send_attachment` is deliberately absent. It needs a file attached to the RULE through a
 * multipart upload, and nothing else in this app uploads to a rule - adding it means a separate
 * upload step, so it is left out rather than half-built.
 *
 * `change_status`, `change_priority` and `add_private_note` are also absent. The server accepts
 * them, but Chatwoot's own UI offers them only for macros, never for automations, and the point
 * here is to match what Chatwoot shows.
 */
const ACTIONS: Record<string, ActionDef> = {
  assign_agent: { key: 'assign_agent', label: 'Assign an agent', kind: 'agent' },
  assign_team: { key: 'assign_team', label: 'Assign a team', kind: 'team' },
  remove_assigned_agent: { key: 'remove_assigned_agent', label: 'Remove assigned agent', kind: 'none' },
  remove_assigned_team: { key: 'remove_assigned_team', label: 'Remove assigned team', kind: 'none' },
  add_label: { key: 'add_label', label: 'Add a label', kind: 'labels' },
  remove_label: { key: 'remove_label', label: 'Remove a label', kind: 'labels' },
  send_message: { key: 'send_message', label: 'Send a message', kind: 'text', hint: 'Sent to the customer as a reply.' },
  send_email_to_team: { key: 'send_email_to_team', label: 'Send an email to a team', kind: 'team_message' },
  send_email_transcript: {
    key: 'send_email_transcript',
    label: 'Send an email transcript',
    kind: 'emails',
    hint: 'Comma-separate several addresses.',
  },
  send_webhook_event: {
    key: 'send_webhook_event',
    label: 'Send a webhook event',
    kind: 'url',
    hint: 'Posted as automation_event.<event name>.',
  },
  mute_conversation: { key: 'mute_conversation', label: 'Mute conversation', kind: 'none' },
  snooze_conversation: { key: 'snooze_conversation', label: 'Snooze conversation', kind: 'none' },
  open_conversation: { key: 'open_conversation', label: 'Open conversation', kind: 'none' },
  pending_conversation: { key: 'pending_conversation', label: 'Mark as pending', kind: 'none' },
  resolve_conversation: { key: 'resolve_conversation', label: 'Resolve conversation', kind: 'none' },
};

const pick = <T>(source: Record<string, T>, keys: string[]): T[] => keys.map((key) => source[key]);

/**
 * Which conditions and actions each event offers.
 *
 * The lists, and their ORDER, are Chatwoot's own - extracted from its dashboard config rather
 * than reconstructed, because they are not derivable from the model: the server would accept a
 * far wider set, and each event exposes a different slice of it. Note the asymmetries that
 * look like mistakes but are not: `conversation_resolved` offers no status or labels condition
 * and cannot change status, and only `message_created` can add or remove labels.
 */
export const AUTOMATION_EVENTS: EventDef[] = [
  {
    value: 'conversation_created',
    label: 'Conversation created',
    description: 'Runs once, when a conversation first appears.',
    conditions: pick(CONDITIONS, [
      'status', 'browser_language', 'mail_subject', 'country_code', 'phone_number',
      'company_name', 'referer', 'email', 'inbox_id', 'conversation_language', 'priority', 'labels',
    ]),
    actions: pick(ACTIONS, [
      'assign_agent', 'assign_team', 'remove_assigned_agent', 'remove_assigned_team',
      'send_email_to_team', 'send_message', 'send_email_transcript', 'mute_conversation',
      'snooze_conversation', 'pending_conversation', 'resolve_conversation', 'send_webhook_event',
    ]),
  },
  {
    value: 'conversation_updated',
    label: 'Conversation updated',
    description: 'Runs whenever a conversation changes - assignment, status, labels and the rest.',
    conditions: pick(CONDITIONS, [
      'status', 'browser_language', 'mail_subject', 'country_code', 'referer', 'phone_number',
      'company_name', 'assignee_id', 'team_id', 'email', 'inbox_id', 'conversation_language',
      'priority', 'labels',
    ]),
    actions: pick(ACTIONS, [
      'assign_agent', 'assign_team', 'remove_assigned_agent', 'remove_assigned_team',
      'send_email_to_team', 'send_message', 'send_email_transcript', 'mute_conversation',
      'snooze_conversation', 'pending_conversation', 'resolve_conversation', 'send_webhook_event',
    ]),
  },
  {
    value: 'conversation_opened',
    label: 'Conversation opened',
    description: 'Runs when a conversation moves into the open state.',
    conditions: pick(CONDITIONS, [
      'browser_language', 'email', 'mail_subject', 'country_code', 'referer', 'assignee_id',
      'phone_number', 'company_name', 'team_id', 'inbox_id', 'conversation_language', 'priority', 'labels',
    ]),
    actions: pick(ACTIONS, [
      'assign_agent', 'assign_team', 'remove_assigned_agent', 'remove_assigned_team',
      'send_email_to_team', 'send_message', 'send_email_transcript', 'mute_conversation',
      'snooze_conversation', 'pending_conversation', 'send_webhook_event',
    ]),
  },
  {
    value: 'conversation_resolved',
    label: 'Conversation resolved',
    description: 'Runs when a conversation is resolved. Good for surveys and follow-ups.',
    conditions: pick(CONDITIONS, [
      'browser_language', 'email', 'mail_subject', 'country_code', 'referer', 'assignee_id',
      'phone_number', 'company_name', 'team_id', 'inbox_id', 'conversation_language', 'priority',
    ]),
    actions: pick(ACTIONS, [
      'assign_agent', 'assign_team', 'remove_assigned_agent', 'remove_assigned_team',
      'send_email_to_team', 'send_message', 'send_email_transcript', 'send_webhook_event',
    ]),
  },
  {
    value: 'message_created',
    label: 'Message created',
    description: 'Runs on every message, incoming or outgoing.',
    conditions: pick(CONDITIONS, [
      'message_type', 'private_note', 'content', 'email', 'inbox_id', 'status', 'assignee_id',
      'team_id', 'priority', 'conversation_language', 'phone_number', 'company_name', 'labels',
    ]),
    actions: pick(ACTIONS, [
      'assign_agent', 'assign_team', 'remove_assigned_agent', 'remove_assigned_team',
      'add_label', 'remove_label', 'send_email_to_team', 'send_message', 'send_email_transcript',
      'mute_conversation', 'snooze_conversation', 'open_conversation', 'pending_conversation',
      'resolve_conversation', 'send_webhook_event',
    ]),
  },
];

export const CONVERSATION_STATUSES = ['open', 'resolved', 'pending', 'snoozed'];
export const CONVERSATION_PRIORITIES = ['urgent', 'high', 'medium', 'low'];
export const MESSAGE_TYPES = ['incoming', 'outgoing'];
export const BOOLEAN_VALUES = ['true', 'false'];

export const eventDef = (event: AutomationEvent): EventDef | undefined =>
  AUTOMATION_EVENTS.find((candidate) => candidate.value === event);

export const conditionDef = (event: AutomationEvent, key: string): ConditionDef | undefined =>
  eventDef(event)?.conditions.find((candidate) => candidate.key === key);

export const actionDef = (event: AutomationEvent, key: string): ActionDef | undefined =>
  eventDef(event)?.actions.find((candidate) => candidate.key === key);

/**
 * Automation rules.
 *
 * Three contract details that are easy to get wrong:
 *
 *  - The write body is **flat**. Unlike teams, labels and webhooks, the controller reads
 *    `params[:conditions]` and `params[:actions]` straight off the top level, so nesting the
 *    body under `automation_rule` loses everything but the name.
 *  - `action_params` is **always an array**, even for a single value: every action handler
 *    reads `params[0]`. A bare string is accepted and then silently does nothing.
 *  - `execution_delay` is NOT sent. It needs the `delayed_automations` feature, and the
 *    controller rejects the whole request with a 422 when the flag is off - so including it
 *    would break create and update on accounts that never asked for a delay.
 *
 * The list response is nested once: `{ payload: [...] }`.
 */
@Injectable({ providedIn: 'root' })
export class AutomationsService {
  private readonly http = inject(HttpClient);

  private readonly _rules = signal<AutomationRule[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly rules = this._rules.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload?: Record<string, unknown>[] }>(`${environment.api}/automation_rules`),
      );
      this._rules.set((res?.payload ?? []).map(toRule));
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  async create(input: AutomationRuleInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.post<unknown>(`${environment.api}/automation_rules`, toBody(input))),
    );
  }

  async update(id: number, input: AutomationRuleInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.patch<unknown>(`${environment.api}/automation_rules/${id}`, toBody(input))),
    );
  }

  /**
   * Flip the active flag on its own.
   *
   * Only `active` is sent: omitting conditions and actions leaves them untouched, because the
   * controller assigns those two only when the keys are present.
   */
  async setActive(id: number, active: boolean): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.patch<unknown>(`${environment.api}/automation_rules/${id}`, { active })),
    );
  }

  /** Chatwoot's own duplicate endpoint, so a near-identical rule need not be retyped. */
  async clone(id: number): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.post<unknown>(`${environment.api}/automation_rules/${id}/clone`, {})),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.delete<unknown>(`${environment.api}/automation_rules/${id}`)),
    );
  }

  private async write(action: () => Promise<unknown>): Promise<boolean> {
    this._error.set(null);
    try {
      await action();
      await this.load();
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }
}

const toCondition = (raw: Record<string, unknown>): AutomationCondition => {
  const operator = raw['query_operator'];
  return {
    attributeKey: String(raw['attribute_key'] ?? ''),
    filterOperator: String(raw['filter_operator'] ?? 'equal_to') as FilterOperator,
    values: Array.isArray(raw['values']) ? (raw['values'] as unknown[]).map(String) : [],
    // An empty string and a missing key both mean "last condition"; normalise them to null so
    // the form has one thing to test.
    queryOperator: operator ? (String(operator).toLowerCase() as 'and' | 'or') : null,
  };
};

const toAction = (raw: Record<string, unknown>): AutomationAction => ({
  actionName: String(raw['action_name'] ?? ''),
  actionParams: Array.isArray(raw['action_params']) ? (raw['action_params'] as unknown[]) : [],
});

const toRule = (raw: Record<string, unknown>): AutomationRule => ({
  id: Number(raw['id'] ?? 0),
  name: String(raw['name'] ?? ''),
  description: raw['description'] == null ? '' : String(raw['description']),
  eventName: String(raw['event_name'] ?? 'conversation_created') as AutomationEvent,
  active: raw['active'] !== false,
  conditions: Array.isArray(raw['conditions'])
    ? (raw['conditions'] as Record<string, unknown>[]).map(toCondition)
    : [],
  actions: Array.isArray(raw['actions'])
    ? (raw['actions'] as Record<string, unknown>[]).map(toAction)
    : [],
  createdOn: Number(raw['created_on'] ?? 0),
});

const toBody = (input: AutomationRuleInput) => ({
  name: input.name.trim(),
  description: input.description.trim(),
  event_name: input.eventName,
  active: input.active,
  conditions: input.conditions.map((condition, index) => ({
    attribute_key: condition.attributeKey,
    filter_operator: condition.filterOperator,
    // The LAST condition joins to nothing. Sending an operator there trips the server's
    // "should have query operator" check, which counts how many conditions lack one.
    query_operator: index === input.conditions.length - 1 ? null : (condition.queryOperator ?? 'and'),
    values: VALUELESS_OPERATORS.includes(condition.filterOperator) ? [] : condition.values,
  })),
  actions: input.actions.map((action) => ({
    action_name: action.actionName,
    action_params: action.actionParams,
  })),
});
