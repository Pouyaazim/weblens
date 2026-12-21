import { browser } from 'wxt/browser';
import { solutionRequestError } from './errors';

const GUEST_KEY = 'weblens.guest.v1';

export function cloudConfig() {
  const url = String(import.meta.env.WXT_SUPABASE_URL ?? '').replace(/\/$/, '');
  const anonKey = String(import.meta.env.WXT_SUPABASE_ANON_KEY ?? '');
  return { url, anonKey, ready: Boolean(url && anonKey) };
}

export async function guestId(): Promise<string> {
  const stored = await browser.storage.local.get(GUEST_KEY);
  if (typeof stored[GUEST_KEY] === 'string' && stored[GUEST_KEY]) return stored[GUEST_KEY] as string;
  const id = crypto.randomUUID();
  await browser.storage.local.set({ [GUEST_KEY]: id });
  return id;
}

export async function cloudPost(action: string, payload: Record<string, unknown>, token?: string): Promise<Record<string, unknown>> {
  const config = cloudConfig();
  if (!config.ready) throw new Error('سرویس راهکار هنوز پیکربندی نشده است.');
  const guest = await guestId();
  let response: Response;
  try {
    response = await fetch(`${config.url}/functions/v1/weblens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.anonKey,
        Authorization: `Bearer ${token || config.anonKey}`,
        'x-weblens-guest': guest,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch (error) {
    throw new Error(solutionRequestError(error instanceof Error ? error.message : 'failed to fetch'));
  }
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof body.message === 'string' ? body.message : '';
    throw new Error(solutionRequestError(message, String(body.error ?? ''), response.status));
  }
  return body;
}
