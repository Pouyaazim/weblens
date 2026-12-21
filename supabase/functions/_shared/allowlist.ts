/** فقط مدل‌هایی که رایگان بودنشان در مستندات رسمی بررسی شده است. مدل خارج از این فهرست فراخوانی نمی‌شود. */
export const FREE_MODELS = {
  groq: {
    text: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    vision: ['qwen/qwen3.8-27b'],
  },
  gemini: {
    text: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    vision: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  },
  openrouter: {
    text: ['openrouter/free', 'z-ai/glm-5.3:free'],
    vision: ['openrouter/free', 'google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3.5-super-vl:free'],
  },
} as const;

export type ProviderId = keyof typeof FREE_MODELS;

export function isAllowedModel(provider: string, model: string, capability: 'text' | 'vision'): boolean {
  const group = FREE_MODELS[provider as ProviderId];
  if (!group) return false;
  return (group[capability] as readonly string[]).includes(model);
}

/** پاسخ OpenRouter فقط وقتی پذیرفته می‌شود که مدل واقعی رایگان باشد. */
export function isFreeOpenRouterResult(model: string | null | undefined, requested?: string): boolean {
  if (!model) return requested === 'openrouter/free' || Boolean(requested?.endsWith(':free'));
  if (model === 'openrouter/free') return true;
  if (requested === 'openrouter/free' && (model.endsWith(':free') || isAllowedListedFree(model))) return true;
  return model.endsWith(':free');
}

function isAllowedListedFree(model: string): boolean {
  return (FREE_MODELS.openrouter.text as readonly string[]).includes(model)
    || (FREE_MODELS.openrouter.vision as readonly string[]).includes(model);
}
