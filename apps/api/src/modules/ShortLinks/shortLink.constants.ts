export const RESERVED_SLUGS = new Set(['api', 'login', 's', 'health', 'uploads']);

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,47}$/;

export const SLUG_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Short-link file uploads only — do not use for job/lead uploads. */
export const MAX_SHORT_LINK_FILE_BYTES = 500 * 1024 * 1024;
