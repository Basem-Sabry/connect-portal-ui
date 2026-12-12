import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SessionService } from '../../../core/services/session.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { AccountSwitcher } from '../../../shared/ui/account-switcher/account-switcher';
import { ThemeToggle } from '../../../shared/ui/theme-toggle/theme-toggle';
import { Icon } from '../../../shared/ui/icon/icon';

@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Avatar, AccountSwitcher, ThemeToggle, Icon],
  templateUrl: './admin-shell.html',
})
export class AdminShell {
  protected readonly session = inject(SessionService);

  protected readonly admin = () => this.session.currentUser()!;
  protected readonly menuOpen = signal(false);
  protected readonly sidebarOpen = signal(false);

  signOut(): void {
    // No navigation here: signOut reloads the document so no stale service survives.
    void this.session.signOut();
  }
}
