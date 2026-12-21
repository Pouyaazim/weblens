import { isAllowedModel, isFreeOpenRouterResult, type ProviderId } from './allowlist.ts';

export interface GatewayKeys {
  groq?: string;
  gemini?: string;
  openrouter?: string;
}

export interface ProviderState {
  provider: ProviderId;
  enabled: boolean;
  priority: number;
  textModel: string;
  visionModel: string;
  exhaustedUntil: string | null;
}

export interface GatewayRequest {
  capability: 'text' | 'vision';
  system: string;
  user: string;
  images?: Array<{ mime: string; base64: string }>;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface GatewaySuccess {
  ok: true;
  provider: ProviderId;
  model: string;
  content: string;
  promptTokens: number | null;
  completionTokens: number | null;
  failovers: number;
  exhaustedProviders: ProviderId[];
}

export interface GatewayFailure {
  ok: false;
  code: 'quota' | 'unavailable' | 'invalid' | 'rejected';
  message: string;
  exhaustedProviders: ProviderId[];
}

export type GatewayResult = GatewaySuccess | GatewayFailure;

type FetchLike = typeof fetch;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryAfterMs(response: Response): number {
  const raw = response.headers.get('retry-after');
  const seconds = raw ? Number(raw) : NaN;
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 8000);
  return 1200;
}

async function callGroq(key: string, model: string, req: GatewayRequest, fetchImpl: FetchLike): Promise<{ response: Response; model: string }> {
  const content: unknown = req.images?.length
    ? [{ type: 'text', text: req.user }, ...req.images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }))]
    : req.user;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs);
  try {
    const response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: req.maxOutputTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: req.system }, { role: 'user', content }],
      }),
    });
    return { response, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(key: string, model: string, req: GatewayRequest, fetchImpl: FetchLike): Promise<{ response: Response; model: string }> {
  const parts: unknown[] = [{ text: req.user }];
  for (const image of req.images ?? []) parts.push({ inline_data: { mime_type: image.mime, data: image.base64 } });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs);
  try {
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: req.maxOutputTokens, responseMimeType: 'application/json' },
      }),
    });
    return { response, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouter(key: string, model: string, req: GatewayRequest, fetchImpl: FetchLike): Promise<{ response: Response; model: string }> {
  const content: unknown = req.images?.length
    ? [{ type: 'text', text: req.user }, ...req.images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }))]
    : req.user;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs);
  try {
    const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://weblens.ir',
        'X-Title': 'WebLens',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: req.maxOutputTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: req.system }, { role: 'user', content }],
      }),
    });
    return { response, model };
  } finally {
    clearTimeout(timer);
  }
}

async function readContent(provider: ProviderId, response: Response): Promise<{ content: string; model: string | null; prompt: number | null; completion: number | null }> {
  const body = await response.json() as Record<string, unknown>;
  if (provider === 'gemini') {
    const candidates = body.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
    const content = candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    const usage = body.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
    return { content, model: null, prompt: usage?.promptTokenCount ?? null, completion: usage?.candidatesTokenCount ?? null };
  }
  const choices = body.choices as Array<{ message?: { content?: string } }> | undefined;
  const usage = body.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  return {
    content: choices?.[0]?.message?.content ?? '',
    model: typeof body.model === 'string' ? body.model : null,
    prompt: usage?.prompt_tokens ?? null,
    completion: usage?.completion_tokens ?? null,
  };
}

export async function runGateway(
  states: ProviderState[],
  keys: GatewayKeys,
  req: GatewayRequest,
  fetchImpl: FetchLike = fetch,
  now = new Date(),
): Promise<GatewayResult> {
  const ordered = [...states].filter((item) => item.enabled).sort((a, b) => a.priority - b.priority);
  let failovers = 0;
  let sawQuota = false;
  let sawRejected = false;
  let sawConfigured = false;
  const exhaustedProviders: ProviderId[] = [];

  for (const state of ordered) {
    const key = keys[state.provider];
    if (!key) continue;
    sawConfigured = true;
    if (state.exhaustedUntil && new Date(state.exhaustedUntil).getTime() > now.getTime()) {
      sawQuota = true;
      failovers += 1;
      continue;
    }
    const model = req.capability === 'vision' ? state.visionModel : state.textModel;
    if (!isAllowedModel(state.provider, model, req.capability)) continue;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const called = state.provider === 'groq'
          ? await callGroq(key, model, req, fetchImpl)
          : state.provider === 'gemini'
            ? await callGemini(key, model, req, fetchImpl)
            : await callOpenRouter(key, model, req, fetchImpl);
        if (called.response.status === 429 || called.response.status === 402 || called.response.status === 503) {
          sawQuota = called.response.status !== 503 || sawQuota;
          if (attempt === 0) {
            await sleep(retryAfterMs(called.response));
            continue;
          }
          if (called.response.status !== 503 && !exhaustedProviders.includes(state.provider)) {
            exhaustedProviders.push(state.provider);
          }
          failovers += 1;
          break;
        }
        if (called.response.status === 401 || called.response.status === 403) {
          sawRejected = true;
          failovers += 1;
          break;
        }
        if (called.response.status === 400 || called.response.status === 404) {
          failovers += 1;
          break;
        }
        if (!called.response.ok) {
          failovers += 1;
          break;
        }
        const parsed = await readContent(state.provider, called.response);
        if (state.provider === 'openrouter' && !isFreeOpenRouterResult(parsed.model ?? model, model)) {
          return { ok: false, code: 'invalid', message: 'paid-model-blocked', exhaustedProviders: [] };
        }
        if (!parsed.content.trim()) {
          failovers += 1;
          break;
        }
        return {
          ok: true,
          provider: state.provider,
          model: parsed.model ?? model,
          content: parsed.content,
          promptTokens: parsed.prompt,
          completionTokens: parsed.completion,
          failovers,
          exhaustedProviders,
        };
      } catch {
        if (attempt === 0) {
          await sleep(800);
          continue;
        }
        failovers += 1;
      }
    }
  }

  if (!sawConfigured) return { ok: false, code: 'unavailable', message: 'no-provider-key', exhaustedProviders };
  if (sawQuota) return { ok: false, code: 'quota', message: 'free-quota-exhausted', exhaustedProviders };
  if (sawRejected) return { ok: false, code: 'rejected', message: 'hosts-rejected', exhaustedProviders };
  return { ok: false, code: 'unavailable', message: 'providers-unavailable', exhaustedProviders };
}
