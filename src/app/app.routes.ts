import { Routes } from '@angular/router';
import { agentGuard, adminGuard, superAdminGuard } from './core/guards/role.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  // The old /admin URLs now live under /settings, which is where Chatwoot puts them.
  { path: 'admin', pathMatch: 'full', redirectTo: 'settings' },
  { path: 'admin/agents', redirectTo: 'settings/agents' },
  { path: 'admin/inboxes', redirectTo: 'settings/inboxes' },
  { path: 'admin/settings', redirectTo: 'settings/policies' },
  {
    /**
     * The super admin surface, which spans every account rather than living inside one.
     *
     * It is NOT nested in the agent shell: that shell's sidebar is account-scoped - channels,
     * conversation counts, the account switcher - and all of it is meaningless, or actively
     * misleading, on a page about a different tenant.
     *
     * Like `login` and `admin`, it must come before the path-less agent shell below, which
     * matches eagerly and would otherwise swallow it.
     */
    path: 'superadmin',
    canActivate: [superAdminGuard],
    loadComponent: () =>
      import('./features/superadmin/shell/superadmin-shell').then((m) => m.SuperAdminShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/superadmin/dashboard/superadmin-dashboard').then((m) => m.SuperAdminDashboard),
      },
      {
        path: 'status',
        loadComponent: () =>
          import('./features/superadmin/status/superadmin-status').then((m) => m.SuperAdminStatus),
      },
      {
        path: 'accounts',
        loadComponent: () =>
          import('./features/superadmin/accounts/accounts-list').then((m) => m.SuperAdminAccounts),
      },
      {
        // Must precede 'accounts/:id', or 'new' is matched as an account id and the detail
        // page asks the gateway for account NaN.
        path: 'accounts/new',
        loadComponent: () =>
          import('./features/superadmin/accounts/account-new').then((m) => m.SuperAdminAccountNew),
      },
      {
        path: 'accounts/:id',
        loadComponent: () =>
          import('./features/superadmin/accounts/account-detail').then((m) => m.SuperAdminAccountDetail),
      },
      {
        path: 'users',
        loadComponent: () =>
          import('./features/superadmin/users/users-list').then((m) => m.SuperAdminUsers),
      },
      {
        // Before 'users/:id', for the same reason as accounts/new.
        path: 'users/new',
        loadComponent: () =>
          import('./features/superadmin/users/user-new').then((m) => m.SuperAdminUserNew),
      },
      {
        path: 'users/:id',
        loadComponent: () =>
          import('./features/superadmin/users/user-detail').then((m) => m.SuperAdminUserDetail),
      },
      {
        path: 'agent-bots',
        loadComponent: () =>
          import('./features/superadmin/bots/bots-list').then((m) => m.SuperAdminBotsList),
      },
      {
        // Before ':id', or "new" is parsed as a bot id.
        path: 'agent-bots/new',
        loadComponent: () =>
          import('./features/superadmin/bots/bot-new').then((m) => m.SuperAdminBotNew),
      },
      {
        path: 'agent-bots/:id',
        loadComponent: () =>
          import('./features/superadmin/bots/bot-detail').then((m) => m.SuperAdminBotDetail),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/superadmin/settings/instance-settings').then((m) => m.SuperAdminSettings),
      },
      {
        path: 'audit',
        loadComponent: () =>
          import('./features/superadmin/audit/audit-log').then((m) => m.SuperAdminAuditLog),
      },
    ],
  },
  {
    /**
     * The agent shell is a LAYOUT route at the root rather than at `/inbox`.
     *
     * It owns the sidebar, which has to stay put across every agent screen, while each screen
     * keeps a URL of its own: `/inbox`, `/inbox/:id`, `/contacts`. Nesting them under `/inbox`
     * instead would either give contacts the URL `/inbox/contacts` - which `:id` would also
     * match, so order would decide the winner - or force a second copy of the sidebar.
     *
     * It must come AFTER `login` and `admin`, because a path-less-prefix route matches eagerly.
     */
    path: '',
    canActivate: [agentGuard],
    loadComponent: () => import('./features/agent/shell/agent-shell').then((m) => m.AgentShell),
    children: [
      {
        path: 'inbox',
        loadComponent: () =>
          import('./features/agent/conversation-empty/conversation-empty').then((m) => m.ConversationEmpty),
      },
      {
        path: 'inbox/:id',
        loadComponent: () =>
          import('./features/agent/conversation-thread/conversation-thread').then((m) => m.ConversationThread),
      },
      {
        path: 'contacts',
        loadComponent: () => import('./features/agent/contacts/contacts-page').then((m) => m.ContactsPage),
      },
      {
        /**
         * Settings lives inside the agent shell so the main rail stays put, and brings its own
         * section menu - the same two-column arrangement Chatwoot uses.
         */
        path: 'settings',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/settings/settings-shell').then((m) => m.SettingsShell),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'general' },
          {
            path: 'general',
            loadComponent: () =>
              import('./features/settings/sections/general-settings').then((m) => m.GeneralSettings),
          },
          {
            path: 'agents',
            loadComponent: () => import('./features/admin/agents/agents-list').then((m) => m.AgentsList),
          },
          {
            path: 'inboxes',
            loadComponent: () => import('./features/admin/inboxes/inboxes-list').then((m) => m.InboxesList),
          },
          {
            // Before `inboxes/:id`, or `:id` would swallow it and try to load inbox "new".
            path: 'inboxes/new',
            loadComponent: () =>
              import('./features/settings/sections/inbox-new').then((m) => m.InboxNew),
          },
          {
            path: 'inboxes/new/:channel',
            loadComponent: () =>
              import('./features/settings/sections/inbox-new-channel').then((m) => m.InboxNewChannel),
          },
          {
            path: 'inboxes/:id',
            loadComponent: () =>
              import('./features/settings/sections/inbox-detail').then((m) => m.InboxDetail),
          },
          {
            path: 'teams',
            loadComponent: () =>
              import('./features/settings/sections/teams-settings').then((m) => m.TeamsSettings),
          },
          {
            path: 'labels',
            loadComponent: () =>
              import('./features/settings/sections/labels-settings').then((m) => m.LabelsSettings),
          },
          {
            path: 'custom-attributes',
            loadComponent: () =>
              import('./features/settings/sections/attributes-settings').then((m) => m.AttributesSettings),
          },
          {
            path: 'canned-responses',
            loadComponent: () =>
              import('./features/settings/sections/canned-settings').then((m) => m.CannedSettings),
          },
          {
            path: 'automations',
            loadComponent: () =>
              import('./features/settings/sections/automations-settings').then((m) => m.AutomationsSettings),
          },
          {
            path: 'integrations',
            loadComponent: () =>
              import('./features/settings/sections/integrations-settings').then((m) => m.IntegrationsSettings),
          },
          {
            path: 'audit-logs',
            loadComponent: () =>
              import('./features/settings/sections/audit-settings').then((m) => m.AuditSettings),
          },
          {
            path: 'policies',
            loadComponent: () =>
              import('./features/admin/settings/settings-page').then((m) => m.SettingsPage),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
