/**
 * OAuth is optional.
 *
 * The app has to boot and behave normally with no Google/Facebook credentials
 * configured — a fresh clone, CI, a contributor who has not registered OAuth
 * apps. So every provider is registered *conditionally* and the frontend asks
 * `GET /auth/providers` which ones are actually live, rather than rendering a
 * button that leads to a 500.
 */
export interface ProviderConfig {
  clientID: string;
  clientSecret: string;
  callbackURL: string;
}

/** The API's own public origin — where providers send the browser back to. */
const API_URL = () => process.env.APP_URL ?? 'http://localhost:3000';

/**
 * Where to hand the browser back to after a successful callback.
 *
 * Reuses CORS_ORIGIN rather than adding another URL to keep in sync. That may
 * legitimately be a comma-separated list in production, so take the first
 * entry — the redirect needs exactly one destination.
 */
export const FRONTEND_URL = () =>
  (process.env.CORS_ORIGIN ?? 'http://localhost:3001').split(',')[0].trim();

function read(
  idKey: string,
  secretKey: string,
  callbackPath: string,
): ProviderConfig | null {
  const clientID = process.env[idKey];
  const clientSecret = process.env[secretKey];

  // Both or neither — a half-configured provider is a misconfiguration worth
  // failing quietly on rather than booting into a broken button.
  if (!clientID || !clientSecret) return null;

  return {
    clientID,
    clientSecret,
    callbackURL: `${API_URL()}${callbackPath}`,
  };
}

export const googleConfig = (): ProviderConfig | null =>
  read(
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    '/api/auth/google/callback',
  );

export const facebookConfig = (): ProviderConfig | null =>
  read(
    'FACEBOOK_CLIENT_ID',
    'FACEBOOK_CLIENT_SECRET',
    '/api/auth/facebook/callback',
  );

export const enabledProviders = () => ({
  google: googleConfig() !== null,
  facebook: facebookConfig() !== null,
});
