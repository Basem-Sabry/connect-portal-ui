/** One channel this contact can be reached on, and the id that channel knows them by. */
export interface ContactInbox {
  inboxId: number;
  inboxName: string;
  channelType: string;
  sourceId: string;
}

export interface Contact {
  id: number;
  name: string;
  identifier: string;
  phoneNumber: string | null;
  avatarColor: string;
  initials: string;

  // ---- Fields below are only populated by the contacts endpoints. ----
  // A contact folded in from a conversation payload carries most of them, but not all, so the
  // contacts page refetches rather than trusting whatever the inbox happened to cache.

  email: string | null;
  /** Chatwoot's own avatar, when the channel supplied one. Empty string means none. */
  thumbnail: string;
  blocked: boolean;
  availabilityStatus: string;
  /** ISO, or '' when Chatwoot did not send one — never the epoch, which reads as real data. */
  lastActivityAt: string;
  createdAt: string;

  /**
   * Chatwoot keeps two attribute bags and they are not interchangeable.
   *
   * `additional_attributes` is a **fixed** set the product itself writes (city, country,
   * company_name, description, social_profiles and some sync bookkeeping), so it is unpacked
   * into named fields here. `custom_attributes` is open-ended key/value defined per account,
   * so it stays a map - naming its keys in a model would be a guess about one deployment.
   */
  company: string;
  city: string;
  country: string;
  description: string;
  socialProfiles: Record<string, string>;
  customAttributes: Record<string, unknown>;

  /**
   * The untouched `additional_attributes` bag.
   *
   * Kept alongside the unpacked fields because Chatwoot **replaces** this bag on update rather
   * than merging into it. Writing it back from the named fields alone would silently drop the
   * keys this app does not model - `country_code`, `avatar_url_hash`, `last_avatar_sync_at` -
   * so an edit must start from what was actually there.
   */
  additionalAttributes: Record<string, unknown>;

  contactInboxes: ContactInbox[];
}
