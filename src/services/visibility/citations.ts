import { z } from 'zod';
import { readBoundedJson } from '@/services/http/bounded-json';

const criteria = z.object({
  query: z.string().trim().min(1).max(500),
  platform: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(100),
  language: z.string().trim().min(2).max(30),
  region: z.string().trim().min(2).max(40),
  date: z.iso.datetime({ offset: true }),
  answer: z.string().trim().min(1).max(20000),
  citations: z.array(z.url({ protocol: /^https?$/ })).max(50),
}).strict();

export type CitationRun = z.infer<typeof criteria>;
export interface CitationExperiment {
  source: 'user-recorded-controlled-experiment' | 'openai-responses-web-search-experiment';
  brand: string;
  runs: CitationRun[];
  measuredAt?: string;
  querySet?: CitationQuerySet;
  failures?: Array<{ query: string; repeat: number; status: number | null }>;
}

export interface CitationQuerySet {
  queries: string[];
  repeats: number;
  model: string;
  language: string;
  region: string;
}

export function parseCitationExperiment(brand: string, input: string): CitationExperiment {
  if (input.length > 500000) throw new Error('حجم ورودی آزمایش بیش از حد مجاز است.');
  return {
    source: 'user-recorded-controlled-experiment',
    brand: z.string().trim().min(1).max(100).parse(brand),
    runs: z.array(criteria).min(1).max(100).parse(JSON.parse(input)),
    measuredAt: new Date().toISOString(),
  };
}

const responseSchema = z.object({
  model: z.string().min(1).max(100),
  status: z.literal('completed'),
  output: z.array(z.object({
    type: z.string(), status: z.string().optional(),
    content: z.array(z.object({
      type: z.string(), text: z.string().optional(),
      annotations: z.array(z.object({ type: z.string(), url: z.string().optional() })).optional(),
    })).optional(),
  })),
});

export function parseCitationResponse(raw: unknown) {
  const response = responseSchema.parse(raw);
  if (!response.output.some((part) => part.type === 'web_search_call' && part.status === 'completed')) {
    throw new Error('No observable web search call.');
  }
  const parts = response.output.filter((part) => part.type === 'message')
    .flatMap((part) => part.content ?? []).filter((part) => part.type === 'output_text');
  const answer = parts.map((part) => part.text ?? '').join('\n').trim();
  if (!answer || answer.length > 20000) throw new Error('Response is not a complete measurable answer.');
  const citations = new Set<string>();
  for (const part of parts) {
    for (const annotation of part.annotations ?? []) {
      if (annotation.type !== 'url_citation' || !annotation.url) continue;
      const parsed = z.url({ protocol: /^https?$/ }).safeParse(annotation.url);
      if (parsed.success) {
        const url = new URL(parsed.data);
        if (!url.username && !url.password) citations.add(url.href);
      }
    }
  }
  return { answer, model: response.model, citations: [...citations].slice(0, 50) };
}

export async function runCitationQuerySet(input: CitationQuerySet, brand: string, apiKey: string): Promise<CitationExperiment> {
  const querySet = z.object({
    queries: z.array(z.string().trim().min(1).max(500)).min(1).max(3),
    model: z.string().trim().min(1).max(100), repeats: z.number().int().min(1).max(2),
    language: z.string().trim().min(2).max(30), region: z.string().trim().regex(/^[A-Z]{2}$/),
  }).parse(input);
  if (!apiKey.trim() || new Set(querySet.queries).size !== querySet.queries.length) throw new Error('Invalid API key or duplicate query.');
  const experiment: CitationExperiment = {
    brand: z.string().trim().min(1).max(100).parse(brand), source: 'openai-responses-web-search-experiment',
    querySet, measuredAt: new Date().toISOString(), runs: [], failures: [],
  };
  for (let repeat = 1; repeat <= querySet.repeats; repeat++) {
    for (const query of querySet.queries) {
      let status: number | null = null;
      try {
        const response = await fetch('https://api.openai.com/v1/responses', {
          method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
          referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45_000),
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: querySet.model, store: false, max_tool_calls: 3, max_output_tokens: 1200,
            tools: [{ type: 'web_search', user_location: { type: 'approximate', country: querySet.region } }],
            tool_choice: { type: 'web_search' },
            instructions: `Answer in the specified language: ${querySet.language}. Cite sources using the search tool.`,
            input: query,
          }),
        });
        if (!response.ok) {
          status = response.status;
          await response.body?.cancel();
          throw new Error('OpenAI API unavailable.');
        }
        experiment.runs.push({
          ...parseCitationResponse(await readBoundedJson(response, 1000000)),
          query, platform: 'OpenAI Responses API', language: querySet.language, region: querySet.region,
          date: new Date().toISOString(),
        });
      } catch {
        experiment.failures?.push({ query, repeat, status });
        if (status !== null || experiment.runs.length === 0) return experiment;
      }
    }
  }
  return experiment;
}

export function compareCitationExperiments(before: CitationExperiment, after: CitationExperiment, url: string) {
  if (before.source !== after.source || before.brand.normalize('NFKC').toLowerCase() !== after.brand.normalize('NFKC').toLowerCase()) return [];
  type Group = ReturnType<typeof summarizeCitations>[number];
  const key = ({ query, platform, model, language, region }: Group) => JSON.stringify([query, platform, model, language, region]);
  const earlier = new Map(summarizeCitations(before, url).map((group) => [key(group), group]));
  return summarizeCitations(after, url).flatMap((group) => {
    const previous = earlier.get(key(group));
    return previous ? [{
      query: group.query, platform: group.platform, model: group.model, language: group.language, region: group.region,
      previousRuns: previous.runs, currentRuns: group.runs,
      citationDelta: group.citations / group.runs - previous.citations / previous.runs,
      mentionDelta: group.mentions / group.runs - previous.mentions / previous.runs,
    }] : [];
  });
}

export function summarizeCitations(experiment: CitationExperiment, pageUrl: string) {
  const slug = (url: string) => { const parsed = new URL(url); parsed.hash = ''; return parsed.href; };
  const page = slug(pageUrl);
  const brand = experiment.brand.normalize('NFKC').toLocaleLowerCase();
  const groups = new Map<string, { query: string; platform: string; model: string; language: string; region: string;
    runs: number; citations: number; mentions: number }>();
  for (const run of experiment.runs) {
    const { query, platform, model, language, region } = run;
    const key = JSON.stringify([query, platform, model, language, region]);
    const group = groups.get(key) ?? { query, platform, model, language, region, runs: 0, citations: 0, mentions: 0 };
    group.runs++;
    if (run.citations.some((url) => slug(url) === page)) group.citations++;
    if (run.answer.normalize('NFKC').toLocaleLowerCase().includes(brand)) group.mentions++;
    groups.set(key, group);
  }
  return [...groups.values()];
}
