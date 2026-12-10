import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../../../core/services/session.service';
import { landingPathFor } from '../../../core/navigation/landing-path';

@Component({
  selector: 'app-login',
  templateUrl: './login.html',
})
export class Login {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly signingIn = this.session.signingIn;
  protected readonly error = this.session.error;

  protected readonly email = signal('');
  protected readonly password = signal('');

  /**
   * Signs in against the gateway, which authenticates with Chatwoot.
   *
   * There is no role picker any more: the destination follows the real Chatwoot role, so an
   * agent cannot land on the admin console by choosing it here.
   */
  protected async submit(event: Event): Promise<void> {
    event.preventDefault();

    const ok = await this.session.signIn(this.email().trim(), this.password());
    if (!ok) return;

    this.router.navigateByUrl(landingPathFor(this.session.view()));
  }
}
