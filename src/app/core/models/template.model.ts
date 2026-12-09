export interface WhatsAppTemplate {
  /** Local sequential id. Meta's own id is a string, kept in {@link externalId}. */
  id: number;
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  body: string;
  /**
   * Placeholder labels. Meta does not name template variables — it only emits `{{1}}`, `{{2}}`
   * — so these are generated positionally rather than invented.
   */
  variables: string[];

  /** Meta's template id, as a string. Needed to actually send the template. */
  externalId?: string;
  /** Which inbox this template belongs to; templates are per-inbox in Chatwoot. */
  inboxId?: number;
  /** Only APPROVED templates can be sent. */
  status?: string;
}
