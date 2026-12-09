import { Component, computed, effect, inject, signal } from '@angular/core';
import { AccountService } from '../../../core/services/account.service';

/** The locales Chatwoot ships a dashboard translation for, trimmed to the common ones. */
const LOCALES = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية (Arabic)' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'pt_BR', label: 'Português (Brasil)' },
  { value: 'it', label: 'Italiano' },
  { value: 'nl', label: 'Nederlands' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'ru', label: 'Русский' },
];

@Component({
  selector: 'app-general-settings',
  templateUrl: './general-settings.html',
  host: { class: 'block' },
})
export class GeneralSettings {
  protected readonly accountService = inject(AccountService);
  protected readonly LOCALES = LOCALES;

  protected readonly name = signal('');
  protected readonly locale = signal('en');
  protected readonly supportEmail = signal('');
  protected readonly domain = signal('');
  protected readonly saved = signal(false);

  protected readonly account = this.accountService.account;

  /** Read-only facts about the deployment, shown so the page is useful before anything is edited. */
  protected readonly accountId = computed(() => this.account()?.id ?? 0);
  protected readonly timezone = computed(() => this.account()?.timezone || '—');
  protected readonly featureCount = computed(() => this.accountService.enabledFeatures().length);

  protected readonly dirty = computed(() => {
    const current = this.account();
    if (!current) return false;
    return (
      this.name() !== current.name ||
      this.locale() !== current.locale ||
      this.supportEmail() !== current.supportEmail ||
      this.domain() !== current.domain
    );
  });

  constructor() {
    // The account arrives asynchronously, so the form is seeded from it rather than from a
    // constructor read that would run before it lands.
    effect(() => {
      const current = this.account();
      if (!current) return;
      this.name.set(current.name);
      this.locale.set(current.locale);
      this.supportEmail.set(current.supportEmail);
      this.domain.set(current.domain);
    });
  }

  async save(): Promise<void> {
    this.saved.set(false);
    const ok = await this.accountService.update({
      name: this.name().trim(),
      locale: this.locale(),
      supportEmail: this.supportEmail().trim(),
      domain: this.domain().trim(),
    });
    if (ok) {
      this.saved.set(true);
      setTimeout(() => this.saved.set(false), 2500);
    }
  }

  reset(): void {
    const current = this.account();
    if (!current) return;
    this.name.set(current.name);
    this.locale.set(current.locale);
    this.supportEmail.set(current.supportEmail);
    this.domain.set(current.domain);
  }
}
