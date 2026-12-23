import { Request } from 'express';

/**
 * Extracts the x-forwarded-prefix header value, stripping trailing slashes.
 * Returns an empty string if the header is absent, empty or not a safe URL
 * path prefix.
 */
export function getForwardedPrefix(req: Request): string {
  const rawPrefix = req.headers['x-forwarded-prefix'];
  if (typeof rawPrefix !== 'string') return '';
  return /^((?:\/[\w.-]+)+)\/*$/.exec(rawPrefix)?.[1] ?? '';
}
