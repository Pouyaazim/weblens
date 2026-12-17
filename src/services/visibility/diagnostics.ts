import { chatCompletion } from '@/services/ai/openrouter';
import { AiError } from '@/types/ai';
import { requestCrux } from '@/services/performance/pagespeed';
import { runCitationQuerySet } from './citations';
import { loadSearchVisibility, SearchProviderError } from './search';

export const diagnosticServices = ['google', 'google-inspection', 'bing', 'crux', 'openai', 'openrouter'] as const;
export type DiagnosticService = typeof diagnosticServices[number];
type State = 'PASS' | 'FAIL' | 'NOT VERIFIED' | 'NOT CONFIGURED';
export interface DiagnosticResult {
  credential: State;
  authentication: State;
  permission: State;
  response: State;
  outcome: 'ok' | 'empty' | 'unauthorized' | 'forbidden' | 'quota' | 'unavailable' | 'not-configured';
  http: number | null;
  testedAt: string | null;
  lastSuccessfulAt: string | null;
}
export const diagnosticDefault: DiagnosticResult = {
  credential: 'NOT CONFIGURED', authentication: 'NOT VERIFIED', permission: 'NOT VERIFIED',
  response: 'NOT VERIFIED', outcome: 'not-configured', http: null, testedAt: null, lastSuccessfulAt: null,
};

export function diagnosticFailure(status: number | null, previous: DiagnosticResult, testedAt: string): DiagnosticResult {
  const http = status !== null && Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
  return {
    ...diagnosticDefault, credential: 'PASS', testedAt, lastSuccessfulAt: previous.lastSuccessfulAt, http,
    authentication: http === 401 ? 'FAIL' : 'NOT VERIFIED',
    permission: http === 403 ? 'FAIL' : 'NOT VERIFIED',
    response: http !== null ? 'FAIL' : 'NOT VERIFIED',
    outcome: http === 401 ? 'unauthorized' : http === 403 ? 'forbidden' : http === 429 ? 'quota' : 'unavailable',
  };
}

export async function runDiagnostic(service: DiagnosticService, input: {
  credential: string; page: string; property: string; model: string; region: string;
}, previous = diagnosticDefault): Promise<DiagnosticResult> {
  if (!input.credential.trim()) return { ...diagnosticDefault, lastSuccessfulAt: previous.lastSuccessfulAt };
  const testedAt = new Date().toISOString();
  let empty = false;
  try {
    if (service === 'google' || service === 'google-inspection' || service === 'bing') {
      const end = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
      const start = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
      const report = await loadSearchVisibility({
        provider: service === 'bing' ? 'bing' : 'google', credential: input.credential,
        page: input.page, property: input.property, dimension: 'date', start, end, inspect: service === 'google-inspection',
      });
      if (service === 'google-inspection' && !report.inspection) return diagnosticFailure(report.inspectionError?.status ?? null, previous, testedAt);
      empty = service !== 'google-inspection' && report.rows.length === 0;
    } else if (service === 'crux') {
      empty = (await requestCrux(input.page, 'mobile', input.credential)).samples.length === 0;
    } else if (service === 'openai') {
      const experiment = await runCitationQuerySet({
        queries: ['What organization maintains the IANA example domains?'], repeats: 1,
        model: input.model, language: 'en', region: input.region,
      }, 'IANA', input.credential);
      if (!experiment.runs.length) return diagnosticFailure(experiment.failures?.[0]?.status ?? null, previous, testedAt);
    } else {
      await chatCompletion(input.credential, input.model, [{ role: 'user', content: 'Reply with the JSON object {"ok":true}.' }], undefined, { jsonMode: true, maxTokens: 32 });
    }
    return { credential: 'PASS', authentication: 'PASS', permission: 'PASS', response: 'PASS',
      outcome: empty ? 'empty' : 'ok', http: null, testedAt, lastSuccessfulAt: testedAt };
  } catch (cause) {
    const status = cause instanceof SearchProviderError ? cause.status
      : cause instanceof AiError ? cause.status ?? null
        : cause instanceof Error ? Number(/^CrUX پاسخ HTTP (\d{3})/.exec(cause.message)?.[1]) || null : null;
    return diagnosticFailure(status, previous, testedAt);
  }
}
