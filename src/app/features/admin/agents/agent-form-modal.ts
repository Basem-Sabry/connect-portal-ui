import { Component, inject, OnInit, computed, input, output, signal } from '@angular/core';
import { Sheet } from '../../../shared/ui/sheet/sheet';
import { AgentsService, ProvisioningStep } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { ApiError } from '../../../core/http/api-error';
import { Agent, AgentRole } from '../../../core/models/agent.model';
import { Icon } from '../../../shared/ui/icon/icon';

const ROLE_OPTIONS: { value: AgentRole; label: string; description: string }[] = [
  { value: 'inbox-agent', label: 'Agent', description: 'Handles assigned conversations' },
  { value: 'inbox-supervisor', label: 'Supervisor', description: 'Can reassign and oversee any conversation' },
  { value: 'inbox-admin', label: 'Admin', description: 'Manages agents, inboxes and settings' },
];

/**
 * Chatwoot's own password rules, enforced here so the error arrives before the request does.
 *
 * Length was the only one checked, and the form said so in as many words -- "this is Chatwoot's
 * own minimum". It is not. Chatwoot also demands an upper case letter, a lower case letter and a
 * punctuation character, and refuses the create outright without them. An admin who typed
 * 123456789 got a 500 back, because the refusal arrived as an exception rather than an answer.
 */
const MIN_PASSWORD = 6;

const PASSWORD_RULES: { test: (v: string) => boolean; label: string }[] = [
  { test: (v) => v.length >= MIN_PASSWORD, label: `at least ${MIN_PASSWORD} characters` },
  { test: (v) => /[A-Z]/.test(v), label: 'an upper case letter' },
  { test: (v) => /[a-z]/.test(v), label: 'a lower case letter' },
  { test: (v) => /[^A-Za-z0-9]/.test(v), label: 'a special character' },
];

@Component({
  selector: 'app-agent-form-modal',
  imports: [Sheet, Icon],
  templateUrl: './agent-form-modal.html',
})
export class AgentFormModal implements OnInit {
  private readonly agentsService = inject(AgentsService);
  protected readonly inboxesService = inject(InboxesService);

  readonly editingAgent = input<Agent | null>(null);
  readonly dismiss = output<void>();

  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly minPassword = MIN_PASSWORD;
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly role = signal<AgentRole>('inbox-agent');
  protected readonly inboxIds = signal<number[]>([]);
  protected readonly submitting = signal(false);
  protected readonly steps = signal<ProvisioningStep[]>([]);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Whether Chatwoot should email the agent to verify their address.
   *
   * Defaults to false: the admin sets a password and no email is sent. Chatwoot's own default is
   * the opposite, and so was this one, on the reasoning that choosing somebody else's password
   * should be a deliberate act rather than something that happens by not reading the form.
   *
   * That reasoning assumed the invite would arrive. Here an operator provisions staff directly,
   * often sitting next to them, and the invite depends on outbound mail being configured and on
   * FRONTEND_URL pointing somewhere real -- a link to a dead tunnel host is worse than no link,
   * because it fails after the admin has already moved on.
   *
   * The caveat it was guarding has not gone away, so the form still states it: the admin has to
   * tell the agent the password themselves, nothing is emailed, and the verification option is
   * one click away for anyone who wants it.
   */
  protected readonly requireEmailVerification = signal(false);
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);

  /** Set after a provision that matched an existing account, where the password was ignored. */
  protected readonly notice = signal<string | null>(null);

  protected readonly isEdit = computed(() => this.editingAgent() !== null);

  /** Which of Chatwoot's rules the typed password still fails, in the order they are listed. */
  protected readonly passwordMissing = computed(() =>
    PASSWORD_RULES.filter((r) => !r.test(this.password())).map((r) => r.label),
  );

  protected readonly passwordProblem = computed(() => {
    const missing = this.passwordMissing();
    if (this.password().length === 0 || missing.length === 0) return null;
    const list =
      missing.length === 1
        ? missing[0]
        : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
    return `Needs ${list}.`;
  });

  protected readonly passwordTooShort = computed(
    () => this.password().length > 0 && this.password().length < MIN_PASSWORD,
  );

  /**
   * Chatwoot provisions users instance-wide, not per account. An email that already exists
   * anywhere on the instance resolves to that user, who is then *added* to this account — and
   * the password typed here is never applied, because they already have one.
   *
   * Only this account's agents can be checked from here; an admin cannot see the instance. So
   * the exact match gets a named warning and everything else gets the general one, both before
   * the submit button. Finding this out from an error afterwards is how an admin ends up
   * believing they set a password that was quietly ignored.
   */
  protected readonly existingAgentWithEmail = computed(() => {
    const typed = this.email().trim().toLowerCase();
    if (!typed.includes('@')) return null;
    return this.agentsService.agents().find((a) => a.email.toLowerCase() === typed) ?? null;
  });

  protected readonly canSubmit = computed(() => {
    const basics =
      this.name().trim().length > 1 &&
      this.email().trim().includes('@') &&
      this.inboxIds().length > 0;
    if (!basics) return false;
    // Editing and the invite flow need no password; setting one is required when skipping
    // verification, since the agent has no other way in.
    if (this.isEdit() || this.requireEmailVerification()) return true;
    return this.passwordMissing().length === 0;
  });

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

  setRequireEmailVerification(required: boolean): void {
    this.requireEmailVerification.set(required);
    // Dropped rather than kept hidden: a password left in a field the admin can no longer see,
    // then sent because they switched back, is not a thing to be clever about.
    if (required) {
      this.password.set('');
      this.showPassword.set(false);
    }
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
    this.error.set(null);
    this.notice.set(null);

    const common = {
      name: this.name().trim(),
      email: this.email().trim(),
      role: this.role(),
      inboxIds: this.inboxIds(),
    };
    const onStep = (step: ProvisioningStep) =>
      this.steps.update((list) =>
        list.some((s) => s.label === step.label)
          ? list.map((s) => (s.label === step.label ? step : s))
          : [...list, step],
      );

    try {
      if (this.requireEmailVerification()) {
        await this.agentsService.provisionAgent(common, onStep);
      } else {
        const result = await this.agentsService.provisionPreconfirmedAgent(
          { ...common, password: this.password() },
          onStep,
        );
        if (result.notice) this.notice.set(result.notice);
      }
      this.done.set(true);
    } catch (err) {
      // Previously an failure left the modal spinning with nothing said. The gateway's refusals
      // here are specific and worth showing verbatim - a seat limit, a disabled instance
      // setting, an unreachable Chatwoot.
      this.error.set(ApiError.from(err).detail);
    } finally {
      this.submitting.set(false);
      // The password does not outlive the attempt, successful or not.
      this.password.set('');
      this.showPassword.set(false);
    }
  }
}
