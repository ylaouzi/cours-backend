import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';

interface Entry {
  userId: string;
  expiresAt: number;
}

/** Long enough to survive a redirect, short enough to be worthless if leaked. */
const TTL_MS = 60_000;

/**
 * One-time codes for handing a session from the OAuth callback to the SPA.
 *
 * The obvious implementation redirects to `/auth/callback?token=<JWT>`. Do not:
 * a URL is the least private place in the browser. It lands in history, in the
 * `Referer` of anything the page then loads, in server access logs, and in
 * anything that syncs history across devices — and that JWT is valid for a day.
 *
 * So the redirect carries a code that is single-use, expires in a minute, and
 * is worth nothing on its own; the SPA POSTs it back to exchange it for the
 * real token. This is the same shape as an OAuth authorization code, for the
 * same reason.
 *
 * In-memory is a deliberate choice, not an oversight: these live for 60
 * seconds, so losing them on restart costs one retry. It does assume a single
 * API instance — behind a load balancer this needs Redis or a table.
 */
@Injectable()
export class AuthCodeStore {
  private codes = new Map<string, Entry>();

  issue(userId: string): string {
    this.sweep();
    // 32 bytes of CSPRNG, url-safe: not guessable inside the 60s window.
    const code = randomBytes(32).toString('base64url');
    this.codes.set(code, { userId, expiresAt: Date.now() + TTL_MS });
    return code;
  }

  /** Returns the userId and burns the code. A second use gets nothing. */
  redeem(code: string): string | null {
    const entry = this.codes.get(code);
    if (!entry) return null;

    // Delete before the expiry check so an expired code cannot be retried.
    this.codes.delete(code);

    if (entry.expiresAt < Date.now()) return null;

    return entry.userId;
  }

  /**
   * Codes are only removed on redemption, so an abandoned login would otherwise
   * sit in the map forever. Sweeping on issue keeps this bounded without a
   * timer that would hold the event loop open.
   */
  private sweep() {
    const now = Date.now();
    for (const [code, entry] of this.codes) {
      if (entry.expiresAt < now) this.codes.delete(code);
    }
  }
}
