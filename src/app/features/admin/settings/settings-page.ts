import { Component, inject } from '@angular/core';
import { SettingsService } from '../../../core/services/settings.service';
import { TemplatesService } from '../../../core/services/templates.service';

@Component({
  selector: 'app-settings-page',
  templateUrl: './settings-page.html',
})
export class SettingsPage {
  protected readonly settingsService = inject(SettingsService);
  protected readonly templatesService = inject(TemplatesService);
}
