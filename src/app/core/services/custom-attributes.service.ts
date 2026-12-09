import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

/** Which record the attribute hangs off. Chatwoot's enum names, sent as-is. */
export type AttributeModel = 'conversation_attribute' | 'contact_attribute';

export type AttributeDisplayType =
  | 'text' | 'number' | 'currency' | 'percent' | 'link' | 'date' | 'list' | 'checkbox';

export const DISPLAY_TYPES: { value: AttributeDisplayType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Currency' },
  { value: 'percent', label: 'Percent' },
  { value: 'link', label: 'Link' },
  { value: 'date', label: 'Date' },
  { value: 'list', label: 'List' },
  { value: 'checkbox', label: 'Checkbox' },
];

export interface CustomAttribute {
  id: number;
  displayName: string;
  description: string;
  key: string;
  displayType: AttributeDisplayType;
  model: AttributeModel;
  /** Only meaningful for `list`; the options a user picks from. */
  values: string[];
}

export interface CustomAttributeInput {
  displayName: string;
  description: string;
  key: string;
  displayType: AttributeDisplayType;
  model: AttributeModel;
  values: string[];
}

/**
 * Names Chatwoot already uses on each record.
 *
 * Taken from `CustomAttributeDefinition::STANDARD_ATTRIBUTES`. The server rejects a clash on
 * create with a message that does not name the offending field, so the check is mirrored here
 * to say which key is taken and why.
 */
const STANDARD_KEYS: Record<AttributeModel, string[]> = {
  conversation_attribute: [
    'status', 'priority', 'assignee_id', 'inbox_id', 'team_id', 'display_id', 'campaign_id',
    'labels', 'browser_language', 'country_code', 'referer', 'created_at', 'last_activity_at',
  ],
  contact_attribute: [
    'name', 'email', 'phone_number', 'identifier', 'country_code', 'city', 'company_name',
    'created_at', 'last_activity_at', 'referer', 'blocked',
  ],
};

/**
 * Custom attribute definitions.
 *
 * Two contract details worth stating:
 *
 *  - The write body is **nested** under `custom_attribute_definition`; the controller does
 *    `params.require(...)`, so a flat body is a 400.
 *  - `attribute_key` is validated against `/\A[\p{L}\p{N}_.\-]+\z/` - letters, digits,
 *    underscore, dot and hyphen only. No spaces. It is also unique per (key, model), so the
 *    same key may exist once on conversations and once on contacts.
 */
@Injectable({ providedIn: 'root' })
export class CustomAttributesService {
  private readonly http = inject(HttpClient);

  private readonly _attributes = signal<CustomAttribute[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly attributes = this._attributes.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  /** Both models in one list; the screen groups them. */
  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const models: AttributeModel[] = ['conversation_attribute', 'contact_attribute'];
      const results = await Promise.all(
        models.map((model) =>
          firstValueFrom(
            this.http.get<Record<string, unknown>[]>(`${environment.api}/custom_attribute_definitions`, {
              params: { attribute_model: model },
            }),
          ),
        ),
      );
      this._attributes.set(results.flat().filter(Boolean).map(toAttribute));
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  /** Chatwoot's key rules, applied to a display name. */
  static keyFrom(displayName: string): string {
    return displayName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/[^\p{L}\p{N}_.-]/gu, '');
  }

  /** Why this key cannot be used, or null when it can. */
  static keyConflict(key: string, model: AttributeModel): string | null {
    if (!key) return 'A key is required.';
    if (!/^[\p{L}\p{N}_.-]+$/u.test(key)) {
      return 'Only letters, digits, underscore, dot and hyphen are allowed.';
    }
    if (STANDARD_KEYS[model].includes(key)) {
      const where = model === 'contact_attribute' ? 'contacts' : 'conversations';
      return `The Backend Service already uses "${key}" on ${where}.`;
    }
    return null;
  }

  async create(input: CustomAttributeInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(
        this.http.post<unknown>(`${environment.api}/custom_attribute_definitions`, {
          custom_attribute_definition: toBody(input),
        }),
      ),
    );
  }

  async update(id: number, input: CustomAttributeInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(
        this.http.patch<unknown>(`${environment.api}/custom_attribute_definitions/${id}`, {
          custom_attribute_definition: toBody(input),
        }),
      ),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.delete<unknown>(`${environment.api}/custom_attribute_definitions/${id}`)),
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

const toAttribute = (raw: Record<string, unknown>): CustomAttribute => ({
  id: Number(raw['id'] ?? 0),
  displayName: String(raw['attribute_display_name'] ?? ''),
  description: raw['attribute_description'] == null ? '' : String(raw['attribute_description']),
  key: String(raw['attribute_key'] ?? ''),
  displayType: (String(raw['attribute_display_type'] ?? 'text') as AttributeDisplayType),
  model: (String(raw['attribute_model'] ?? 'conversation_attribute') as AttributeModel),
  values: Array.isArray(raw['attribute_values']) ? (raw['attribute_values'] as unknown[]).map(String) : [],
});

const toBody = (input: CustomAttributeInput) => ({
  attribute_display_name: input.displayName.trim(),
  attribute_description: input.description.trim(),
  attribute_key: input.key.trim(),
  attribute_display_type: input.displayType,
  attribute_model: input.model,
  // Only a list has options; sending them for other types would store noise.
  attribute_values: input.displayType === 'list' ? input.values.filter((v) => v.trim()) : [],
});
