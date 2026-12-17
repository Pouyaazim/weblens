import { browser } from 'wxt/browser';
import { SearchProviderError } from './search';

type TokenResult = string | { token?: string; grantedScopes?: string[] } | undefined;
interface GoogleIdentity {
  getAuthToken(details: { interactive: boolean }): Promise<TokenResult>;
  removeCachedAuthToken(details: { token: string }): Promise<void>;
}

function identityApi(): GoogleIdentity | undefined {
  return (globalThis as typeof globalThis & { chrome?: { identity?: GoogleIdentity } }).chrome?.identity;
}

export function googleOAuthAvailable(): boolean {
  return Boolean(identityApi() && browser.runtime.getManifest().oauth2?.client_id);
}

export async function withGoogleAccess<T>(
  operation: (token: string) => Promise<T>,
  identity = identityApi(),
): Promise<T> {
  if (!identity) throw new Error('Google OAuth is unavailable in this browser.');
  async function access(interactive: boolean) {
    const result = await identity!.getAuthToken({ interactive });
    const token = typeof result === 'string' ? result : result?.token;
    if (!token) throw new Error('Google OAuth did not grant access.');
    if (typeof result === 'object' && result.grantedScopes?.length
      && !result.grantedScopes.includes('https://www.googleapis.com/auth/webmasters.readonly')) {
      throw new Error('Google Search Console read access was not granted.');
    }
    return token;
  }
  const first = await access(true);
  try {
    return await operation(first);
  } catch (error) {
    if (!(error instanceof SearchProviderError) || error.status !== 401) throw error;
    await identity.removeCachedAuthToken({ token: first });
    return operation(await access(false));
  }
}
