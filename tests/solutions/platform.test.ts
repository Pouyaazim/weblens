import { describe, expect, it } from 'vitest';
import { isAllowedModel, isFreeOpenRouterResult } from '../../supabase/functions/_shared/allowlist';
import { shouldResetCycle } from '../../supabase/functions/_shared/cycle';
import { assertPublicHttpUrl, imageFailureMessage } from '../../supabase/functions/_shared/ssrf';
import { solutionRequestError } from '@/services/cloud/errors';
import { runGateway } from '../../supabase/functions/_shared/gateway';
import { needsVision, parseSolution, SOLUTION_SYSTEM, taskHint } from '../../supabase/functions/_shared/solution-schema';
import { sameGuest } from '../../supabase/functions/_shared/access';
import { groupSolutionIssues, needsVisionCheck, pageMainText, solutionContext } from '@/services/solutions/groups';
import { buildSolutionPage } from '../../supabase/functions/_shared/solution-schema';
import { analyzePage } from '@/services/analysis-service';
import { articlePage } from '../fixtures/pages';

describe('platform guards', () => {
  it('rejects private and local image URLs', () => {
    expect(() => assertPublicHttpUrl('http://127.0.0.1/a.png')).toThrow();
    expect(() => assertPublicHttpUrl('http://192.168.1.4/a.png')).toThrow();
    expect(() => assertPublicHttpUrl('http://169.254.169.254/latest')).toThrow();
    expect(assertPublicHttpUrl('https://example.com/a.png').hostname).toBe('example.com');
  });

  it('allows only listed free models', () => {
    expect(isAllowedModel('groq', 'openai/gpt-oss-120b', 'text')).toBe(true);
    expect(isAllowedModel('groq', 'openai/gpt-oss-120b', 'vision')).toBe(false);
    expect(isAllowedModel('groq', 'qwen/qwen3.8-27b', 'vision')).toBe(true);
    expect(isAllowedModel('openrouter', 'openai/gpt-4o', 'text')).toBe(false);
    expect(isFreeOpenRouterResult('google/gemma-4-26b-a4b-it:free')).toBe(true);
    expect(isFreeOpenRouterResult('openai/gpt-4o')).toBe(false);
    expect(isFreeOpenRouterResult('openai/gpt-4o', 'openrouter/free')).toBe(false);
  });

  it('resets the daily cycle when the date changes', () => {
    expect(shouldResetCycle('2026-12-19', '2026-12-20')).toBe(true);
    expect(shouldResetCycle('2026-12-20', '2026-12-20')).toBe(false);
  });

  it('falls back from Groq quota to Gemini and never calls a paid model', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('groq.com')) return new Response('quota', { status: 429, headers: { 'retry-after': '0' } });
      if (url.includes('generativelanguage.googleapis.com')) {
        return Response.json({ candidates: [{ content: { parts: [{ text: '{"summary":"ok","items":[{"suggested":"عنوان"}]}' }] } }] });
      }
      return new Response('no', { status: 500 });
    }) as typeof fetch;

    const result = await runGateway([
      { provider: 'groq', enabled: true, priority: 1, textModel: 'openai/gpt-oss-120b', visionModel: 'qwen/qwen3.8-27b', exhaustedUntil: null },
      { provider: 'gemini', enabled: true, priority: 2, textModel: 'gemini-3.5-flash-lite', visionModel: 'gemini-3.5-flash-lite', exhaustedUntil: null },
      { provider: 'openrouter', enabled: true, priority: 3, textModel: 'openrouter/free', visionModel: 'google/gemma-4-26b-a4b-it:free', exhaustedUntil: null },
    ], { groq: 'g', gemini: 'm', openrouter: 'o' }, {
      capability: 'text',
      system: 's',
      user: 'u',
      maxOutputTokens: 200,
      timeoutMs: 2000,
    }, fetchImpl);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.provider).toBe('gemini');
    expect(calls.some((url) => url.includes('openrouter.ai'))).toBe(false);
  });

  it('stops when every free provider is exhausted', async () => {
    const fetchImpl = (async () => new Response('quota', { status: 429, headers: { 'retry-after': '0' } })) as typeof fetch;
    const result = await runGateway([
      { provider: 'groq', enabled: true, priority: 1, textModel: 'openai/gpt-oss-120b', visionModel: 'qwen/qwen3.8-27b', exhaustedUntil: null },
      { provider: 'gemini', enabled: true, priority: 2, textModel: 'gemini-3.5-flash-lite', visionModel: 'gemini-3.5-flash-lite', exhaustedUntil: null },
      { provider: 'openrouter', enabled: true, priority: 3, textModel: 'openrouter/free', visionModel: 'google/gemma-4-26b-a4b-it:free', exhaustedUntil: null },
    ], { groq: 'g', gemini: 'm', openrouter: 'o' }, {
      capability: 'text', system: 's', user: 'u', maxOutputTokens: 100, timeoutMs: 1000,
    }, fetchImpl);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('quota');
  });

  it('rejects invalid model JSON and groups only real issues', () => {
    expect(() => parseSolution('not json')).toThrow();
    const parsed = parseSolution('{"summary":"ok","diagnosis":"عنوان کوتاه است","items":[{"suggested":"عنوان"}]}');
    expect(parsed.diagnosis).toBe('عنوان کوتاه است');
    const groups = groupSolutionIssues(analyzePage(articlePage));
    expect(groups.every((group) => group.title && group.issues.length > 0 && group.current)).toBe(true);
  });

  it('treats image-alt checks as vision tasks and binds solutions to the same guest', () => {
    expect(needsVision('seo.images.alt')).toBe(true);
    expect(needsVision('seo.images.alt.empty')).toBe(true);
    expect(needsVision('images.alt.quality')).toBe(true);
    expect(needsVision('seo.title.length')).toBe(false);
    expect(needsVisionCheck('seo.images.alt.length')).toBe(true);
    expect(sameGuest('guest-a', 'guest-a')).toBe(true);
    expect(sameGuest('guest-a', 'guest-b')).toBe(false);
    expect(sameGuest(null, 'guest-a')).toBe(false);
  });

  it('builds solution context from the analyzed site page, not generic text', () => {
    const analysis = analyzePage(articlePage);
    const group = groupSolutionIssues(analysis)[0];
    expect(group).toBeTruthy();
    const context = solutionContext(analysis, group!);
    expect(context.domain).toBe('example.com');
    expect(context.h1).toContain('راهنمای کامل سئو برای وب‌سایت‌های فارسی');
    expect(context.mainText).toContain('سئو');
    expect(pageMainText(analysis).length).toBeGreaterThan(40);
    const page = buildSolutionPage(context as unknown as Record<string, unknown>);
    expect(page.domain).toBe('example.com');
    expect(page.mainText).toContain('سئو');
  });

  it('returns a rejected result when every free host refuses the request', async () => {
    const fetchImpl = (async () => new Response('no', { status: 403 })) as typeof fetch;
    const result = await runGateway([
      { provider: 'groq', enabled: true, priority: 1, textModel: 'openai/gpt-oss-120b', visionModel: 'qwen/qwen3.8-27b', exhaustedUntil: null },
      { provider: 'gemini', enabled: true, priority: 2, textModel: 'gemini-3.5-flash-lite', visionModel: 'gemini-3.5-flash-lite', exhaustedUntil: null },
      { provider: 'openrouter', enabled: true, priority: 3, textModel: 'openrouter/free', visionModel: 'google/gemma-4-26b-a4b-it:free', exhaustedUntil: null },
    ], { groq: 'g', gemini: 'm', openrouter: 'o' }, {
      capability: 'text', system: 's', user: 'u', maxOutputTokens: 100, timeoutMs: 1000,
    }, fetchImpl);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('rejected');
  });

  it('asks for alt from the page section when an image is not inspected', () => {
    expect(taskHint('seo.images.alt')).toContain('section heading');
    expect(taskHint('seo.images.alt')).toContain('not attached');
    expect(SOLUTION_SYSTEM).toContain('Never tell the user that an image was not received');
    expect(SOLUTION_SYSTEM).toContain('Do not start alt with');
    expect(SOLUTION_SYSTEM).not.toContain('never invent alt text unless the image was fetched');
  });

  it('shows a Persian message when a host rejects the solution request', () => {
    expect(imageFailureMessage('host-rejected')).toBe('میزبان تصویر دریافت را رد کرد.');
    expect(solutionRequestError('Failed to fetch')).toMatch(/میزبان سرویس دریافت درخواست را رد کرد/);
    expect(solutionRequestError('Invalid JWT', '', 401)).toMatch(/میزبان سرویس دریافت درخواست را رد کرد/);
    expect(solutionRequestError('', 'rejected', 502)).toMatch(/میزبان‌های سرویس هوش مصنوعی/);
  });
});
