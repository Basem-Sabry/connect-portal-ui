import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AccountService } from '../../core/services/account.service';
import { SessionService } from '../../core/services/session.service';

/**
 * One entry in the settings menu.
 *
 * `feature` is Chatwoot's own flag name on `account.features`. Leaving it undefined means the
 * section is always available (General and Audit logs have no flag of their own).
 */
export interface SettingsSection {
  path: string;
  label: string;
  description: string;
  icon: string;
  feature?: string;
  /** Only an administrator may open it. Everything here is admin-only except the profile. */
  adminOnly?: boolean;
}

/** Chatwoot's own ordering, which is what makes the menu recognisable. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { path: 'general', label: 'General', description: 'Account name, language and support address', icon: 'cog' },
  { path: 'agents', label: 'Agents', description: 'People who work your inboxes', icon: 'agents', feature: 'agent_management' },
  { path: 'teams', label: 'Teams', description: 'Group agents to route work', icon: 'teams', feature: 'team_management' },
  { path: 'inboxes', label: 'Inboxes', description: 'Channels connected to this account', icon: 'inbox', feature: 'inbox_management' },
  { path: 'labels', label: 'Labels', description: 'Tags for organising conversations', icon: 'label', feature: 'labels' },
  // { path: 'custom-attributes', label: 'Custom attributes', description: 'Extra fields on contacts and conversations', icon: 'attributes', feature: 'custom_attributes' },
  { path: 'canned-responses', label: 'Canned responses', description: 'Saved replies, inserted by short code', icon: 'canned', feature: 'canned_responses' },
  { path: 'automations', label: 'Automations', description: 'Rules that act on conversations by themselves', icon: 'automation', feature: 'automations' },
  // { path: 'audit-logs', label: 'Audit logs', description: 'Who changed what, and when', icon: 'audit' },
  // { path: 'integrations', label: 'Integrations', description: 'Apps and webhooks', icon: 'integrations', feature: 'integrations' },
];

@Component({
  selector: 'app-settings-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet],
  templateUrl: './settings-shell.html',
  // Routed into the agent shell's <main> as a flex item; see ConversationThread for why the
  // host needs sizing of its own.
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class SettingsShell {
  private readonly accountService = inject(AccountService);
  private readonly session = inject(SessionService);

  protected readonly menuOpen = signal(false);

  protected readonly isAdmin = computed(() => this.session.currentUser()?.role !== 'inbox-agent');

  /**
   * The sections to show.
   *
   * Filtered by Chatwoot's flags, so the menu is whatever Chatwoot would show for this account.
   * While the account is still loading there are no flags yet, and showing everything then
   * would make unavailable sections flash in - so only the unflagged ones render until it lands.
   */
  protected readonly sections = computed(() => {
    const loaded = this.accountService.account() !== null;
    return SETTINGS_SECTIONS.filter((section) => {
      if (!section.feature) return true;
      return loaded && this.accountService.has(section.feature);
    });
  });

  protected readonly accountName = computed(() => this.accountService.account()?.name ?? '');
}
