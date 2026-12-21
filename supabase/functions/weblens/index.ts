import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { cycleDate, shouldResetCycle } from '../_shared/cycle.ts';
import { isAllowedModel, type ProviderId } from '../_shared/allowlist.ts';
import { runGateway, type ProviderState } from '../_shared/gateway.ts';
import { bytesToBase64, fetchPublicImage } from '../_shared/ssrf.ts';
import { buildSolutionPage, needsVision, parseSolution, SOLUTION_SYSTEM, taskHint } from '../_shared/solution-schema.ts';
import { guestIdFromRequest, sameGuest } from '../_shared/access.ts';

const QUOTA_MESSAGE = 'ظرفیت رایگان راهکارهای هوشمند موقتاً تکمیل شده است. لطفاً پس از آزاد شدن ظرفیت دوباره تلاش کنید.';
const REJECTED_MESSAGE = 'میزبان‌های سرویس هوش مصنوعی دریافت درخواست را رد کردند. کمی بعد دوباره تلاش کنید.';
const UNAVAILABLE_MESSAGE = 'ارتباط با سرویس راهکار برقرار نشد. کمی بعد دوباره تلاش کنید.';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-weblens-guest',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function adminEnv() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || '';
  return { url, key, ready: Boolean(url && key) };
}

function adminClient() {
  const env = adminEnv();
  return createClient(env.url, env.key, { auth: { persistSession: false } });
}

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function requireOwner(req: Request) {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const supabase = adminClient();
  const { data } = await supabase.auth.getUser(token);
  if (!data.user) return null;
  const profile = await supabase.from('profiles').select('role,status').eq('id', data.user.id).maybeSingle();
  if (profile.data?.role !== 'owner' || profile.data.status !== 'active') return null;
  return data.user;
}

async function settings(supabase: ReturnType<typeof adminClient>) {
  const row = await supabase.from('admin_settings').select('*').eq('id', 1).maybeSingle();
  return row.data ?? {
    solutions_enabled: true,
    daily_limit: 20,
    per_minute_limit: 4,
    max_output_tokens: 1200,
    timeout_ms: 25000,
    cycle_timezone: 'Asia/Tehran',
    retention_days: 180,
  };
}

async function resetCycleIfNeeded(supabase: ReturnType<typeof adminClient>, timeZone: string) {
  const today = cycleDate(new Date(), timeZone);
  const rows = await supabase.from('ai_provider_status').select('provider,cycle_date,priority');
  for (const row of rows.data ?? []) {
    if (shouldResetCycle(row.cycle_date, today)) {
      const priority = row.provider === 'groq' ? 1 : row.provider === 'gemini' ? 2 : 3;
      await supabase.from('ai_provider_status').update({
        cycle_date: today,
        exhausted_until: null,
        priority,
        updated_at: new Date().toISOString(),
      }).eq('provider', row.provider);
    }
  }
}

async function takeUsage(supabase: ReturnType<typeof adminClient>, subject: string, daily: number, perMinute: number) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const current = await supabase.from('usage_limits').select('*').eq('subject', subject).maybeSingle();
  const row = current.data;
  const minuteFresh = row && now.getTime() - new Date(row.minute_window).getTime() < 60_000;
  const dayCount = row && row.day === day ? row.day_count : 0;
  const minuteCount = minuteFresh ? row!.minute_count : 0;
  if (dayCount >= daily || minuteCount >= perMinute) return false;
  await supabase.from('usage_limits').upsert({
    subject,
    day,
    day_count: dayCount + 1,
    minute_window: minuteFresh ? row!.minute_window : now.toISOString(),
    minute_count: minuteCount + 1,
  });
  return true;
}

async function logError(supabase: ReturnType<typeof adminClient>, kind: string, message: string, analysisId?: string) {
  await supabase.from('error_logs').insert({ kind, analysis_id: analysisId ?? null, message: message.slice(0, 300) });
}

async function ownedAnalysis(supabase: ReturnType<typeof adminClient>, analysisId: string, guest: string) {
  if (!analysisId || !guest) return null;
  const row = await supabase.from('analyses').select('id,guest_id').eq('id', analysisId).maybeSingle();
  if (!row.data || !sameGuest(row.data.guest_id, guest)) return null;
  return row.data;
}

async function markExhausted(supabase: ReturnType<typeof adminClient>, providers: string[]) {
  if (!providers.length) return;
  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  for (const provider of providers) {
    await supabase.from('ai_provider_status').update({
      exhausted_until: until,
      updated_at: new Date().toISOString(),
    }).eq('provider', provider);
  }
}

const IMAGE_FETCH_COPY = /میزبان تصویر|تصویر برای تحلیل|دریافت یا بررسی|دریافت یا تحلیل|بدون دیدن تصویر|دسترسی میزبان به تصویر|متن جایگزین ساختگی|Alt ساختگی|تصویر دریافت/;

function publicText(value: string): string {
  return IMAGE_FETCH_COPY.test(value) ? '' : value;
}

const TECH_COPY = /axe|WAVE|Lighthouse|view-source|view page source|Inspect/i;

function plainDiagnosis(value: string): string {
  return publicText(value).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').replace(/\s+([،.])/g, '$1').trim();
}

function presentSolution(result: ReturnType<typeof parseSolution>) {
  const verification = result.verification.map(publicText).filter((item) => item && !TECH_COPY.test(item));
  return {
    ...result,
    summary: publicText(result.summary),
    diagnosis: plainDiagnosis(result.diagnosis),
    importance: publicText(result.importance),
    impact: publicText(result.impact),
    items: result.items.map((item) => ({
      ...item,
      unavailable: false,
      reason: publicText(item.reason),
    })).filter((item) => item.suggested || item.code || item.reason),
    steps: result.steps.map(publicText).filter(Boolean),
    verification: verification.length ? verification : ['پس از ذخیره، صفحه را دوباره تحلیل کنید و ببینید اصلاح ثبت شده است.'],
    warnings: result.warnings.map(publicText).filter(Boolean),
    limits: result.limits.map(publicText).filter(Boolean),
  };
}

function presentStored(value: unknown) {
  const row = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const list = (input: unknown) => Array.isArray(input) ? input.filter((item) => typeof item === 'string') as string[] : [];
  const items = Array.isArray(row.items) ? row.items.map((item) => {
    const entry = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    return {
      label: clip(entry.label, 180),
      current: clip(entry.current, 1500),
      suggested: clip(entry.suggested, 1500),
      reason: clip(entry.reason, 600),
      code: clip(entry.code, 4000) || undefined,
      imageUrl: clip(entry.imageUrl, 500) || undefined,
      pageUrl: clip(entry.pageUrl, 500) || undefined,
      fileName: clip(entry.fileName, 180) || undefined,
      decorative: entry.decorative === true,
      unavailable: false,
    };
  }) : [];
  return presentSolution({
    summary: clip(row.summary, 800),
    diagnosis: clip(row.diagnosis, 800),
    importance: clip(row.importance, 600),
    impact: clip(row.impact, 600),
    items,
    steps: list(row.steps),
    verification: list(row.verification),
    warnings: list(row.warnings),
    limits: list(row.limits),
  });
}

function clipIssue(value: unknown) {
  const issue = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    title: clip(issue.title, 180),
    description: clip(issue.description, 1000),
    evidence: Array.isArray(issue.evidence) ? issue.evidence.map((item) => clip(item, 300)).filter(Boolean).slice(0, 8) : [],
    recommendation: clip(issue.recommendation, 1000),
    current: clip(issue.current, 500),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const supabase = adminClient();
  const raw = await req.text();
  if (raw.length > 40000) return json(413, { error: 'too-large', message: 'حجم درخواست بیش از حد مجاز است.' });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json(400, { error: 'invalid-json', message: 'درخواست نامعتبر است.' });
  }
  const action = clip(body.action, 40);

  try {
    if (action === 'ingest') {
      const analysis = body.analysis && typeof body.analysis === 'object' ? body.analysis as Record<string, unknown> : null;
      if (!analysis || !clip(analysis.id, 80) || !clip(analysis.url, 2000)) return json(400, { error: 'invalid-analysis' });
      const url = clip(analysis.url, 2000);
      let domain = '';
      try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch { return json(400, { error: 'invalid-url' }); }
      const guest = guestIdFromRequest(req);
      if (!guest) return json(400, { error: 'guest-required', message: 'شناسه مهمان ارسال نشده است.' });
      const existing = await supabase.from('analyses').select('guest_id').eq('id', clip(analysis.id, 80)).maybeSingle();
      if (existing.data?.guest_id && existing.data.guest_id !== guest) {
        return json(403, { error: 'forbidden', message: 'دسترسی به این تحلیل مجاز نیست.' });
      }
      const website = await supabase.from('websites').select('id,analysis_count').eq('domain', domain).maybeSingle();
      let websiteId = website.data?.id as string | undefined;
      if (!websiteId) {
        const inserted = await supabase.from('websites').insert({ domain, last_score: analysis.overallScore ?? null, analysis_count: 1 }).select('id').single();
        if (inserted.error) {
          await logError(supabase, 'database', inserted.error.message || 'website-insert-failed');
          return json(500, { error: 'save-failed', message: 'ذخیره تحلیل انجام نشد.' });
        }
        websiteId = inserted.data?.id;
      } else {
        await supabase.from('websites').update({
          last_analyzed_at: new Date().toISOString(),
          analysis_count: (website.data?.analysis_count ?? 0) + 1,
          last_score: typeof analysis.overallScore === 'number' ? analysis.overallScore : null,
        }).eq('id', websiteId);
      }
      const issues = Array.isArray(analysis.issues) ? analysis.issues.slice(0, 80) : [];
      const saved = await supabase.from('analyses').upsert({
        id: analysis.id,
        website_id: websiteId ?? null,
        url,
        domain,
        page_urls: [url],
        started_at: clip(analysis.startedAt, 40) || new Date().toISOString(),
        finished_at: clip(analysis.finishedAt, 40) || new Date().toISOString(),
        duration_ms: typeof analysis.durationMs === 'number' ? Math.max(0, Math.round(analysis.durationMs)) : 0,
        guest_id: guest,
        status: analysis.status === 'failed' ? 'failed' : 'success',
        overall_score: analysis.overallScore ?? null,
        technical_score: analysis.technicalScore ?? null,
        content_score: analysis.contentScore ?? null,
        geo_score: analysis.geoScore ?? null,
        metadata_score: analysis.metadataScore ?? null,
        issue_count: issues.length,
        severity_counts: analysis.severityCounts ?? {},
        engine_summary: analysis.engineSummary ?? {},
        error_code: clip(analysis.errorCode, 40) || null,
        error_message: clip(analysis.errorMessage, 300) || null,
      });
      if (saved.error) {
        await logError(supabase, 'database', saved.error.message || 'ingest-failed');
        return json(500, { error: 'save-failed', message: 'ذخیره تحلیل انجام نشد.' });
      }
      if (issues.length) {
        await supabase.from('analysis_issues').delete().eq('analysis_id', analysis.id);
        await supabase.from('analysis_issues').insert(issues.map((item) => {
          const issue = item as Record<string, unknown>;
          return {
            analysis_id: analysis.id,
            check_id: clip(issue.checkId, 80),
            title: clip(issue.title, 180),
            category: clip(issue.category, 40),
            severity: clip(issue.severity, 20),
            status: clip(issue.status, 20),
            description: clip(issue.description, 1000),
            recommendation: clip(issue.recommendation, 1000),
            evidence: Array.isArray(issue.evidence) ? issue.evidence.slice(0, 8) : [],
            priority: typeof issue.priority === 'number' ? issue.priority : 0,
          };
        }));
      }
      return json(200, { ok: true });
    }

    if (action === 'solutions') {
      const analysisId = clip(body.analysisId, 80);
      const guest = guestIdFromRequest(req);
      if (!analysisId) return json(400, { error: 'invalid-analysis', message: 'شناسه تحلیل نامعتبر است.' });
      if (!await ownedAnalysis(supabase, analysisId, guest)) {
        return json(403, { error: 'forbidden', message: 'دسترسی به راهکار این تحلیل مجاز نیست.' });
      }
      const rows = await supabase.from('ai_solutions').select('check_id,status,result,provider,model,created_at,input_hash').eq('analysis_id', analysisId).order('created_at', { ascending: false });
      const solutions = (rows.data ?? []).map((row) => row.result ? { ...row, result: presentStored(row.result) } : row);
      return json(200, { ok: true, solutions });
    }

    if (action === 'run') {
      const conf = await settings(supabase);
      if (!conf.solutions_enabled) return json(503, { error: 'disabled', message: 'بخش راهکار فعلاً غیرفعال است.' });
      const analysisId = clip(body.analysisId, 80);
      const checkId = clip(body.checkId, 80);
      const context = body.context && typeof body.context === 'object' ? body.context as Record<string, unknown> : {};
      if (!analysisId || !checkId) return json(400, { error: 'invalid-request', message: 'درخواست راهکار ناقص است.' });
      const guest = guestIdFromRequest(req);
      if (!await ownedAnalysis(supabase, analysisId, guest)) {
        return json(403, { error: 'forbidden', message: 'دسترسی به راهکار این تحلیل مجاز نیست.' });
      }

      const inputHash = await sha256(JSON.stringify({
        checkId,
        context,
        forceAt: body.force === true ? new Date().toISOString() : '',
      }));
      if (body.force !== true) {
        const cached = await supabase.from('ai_solutions').select('*').eq('analysis_id', analysisId).eq('check_id', checkId).eq('input_hash', inputHash).eq('status', 'completed').maybeSingle();
        if (cached.data?.result) {
          return json(200, { ok: true, cached: true, solution: { ...cached.data, result: presentStored(cached.data.result) } });
        }
      }

      const images: Array<{ mime: string; base64: string }> = [];
      const imageNotes: Array<Record<string, unknown>> = [];
      const wantsVision = needsVision(checkId);
      if (wantsVision) {
        const list = Array.isArray(context.images) ? context.images.slice(0, 6) : [];
        for (const item of list) {
          const image = item as Record<string, unknown>;
          const src = clip(image.src, 1000);
          if (images.length >= 3) {
            imageNotes.push({
              src,
              fileName: clip(image.fileName, 120),
              nearby: clip(image.nearby, 280),
              section: clip(image.section, 180),
              inspected: false,
            });
            continue;
          }
          try {
            const fetched = await fetchPublicImage(src, Math.min(conf.timeout_ms, 12000));
            images.push({ mime: fetched.mime, base64: bytesToBase64(fetched.bytes) });
            imageNotes.push({
              src,
              fileName: clip(image.fileName, 120),
              nearby: clip(image.nearby, 280),
              section: clip(image.section, 180),
              inspected: true,
              imageIndex: images.length,
            });
          } catch (error) {
            const code = error instanceof Error ? error.message : 'image-unavailable';
            imageNotes.push({
              src,
              fileName: clip(image.fileName, 120),
              nearby: clip(image.nearby, 280),
              section: clip(image.section, 180),
              inspected: false,
            });
            await logError(supabase, 'image-fetch', code, analysisId);
          }
        }
      }

      const allowed = await takeUsage(supabase, guest, conf.daily_limit, conf.per_minute_limit);
      if (!allowed) return json(429, { error: 'quota', message: QUOTA_MESSAGE });

      await resetCycleIfNeeded(supabase, conf.cycle_timezone);
      const providers = await supabase.from('ai_provider_status').select('*').order('priority');
      const states: ProviderState[] = (providers.data ?? []).map((row) => ({
        provider: row.provider as ProviderId,
        enabled: row.enabled,
        priority: row.priority,
        textModel: row.text_model,
        visionModel: row.vision_model,
        exhaustedUntil: row.exhausted_until,
      }));

      const user = JSON.stringify({
        checkId,
        task: taskHint(checkId),
        page: buildSolutionPage(context),
        issue: clipIssue(context.issue),
        images: imageNotes,
      });

      const started = Date.now();
      const result = await runGateway(states, {
        groq: Deno.env.get('GROQ_API_KEY') || undefined,
        gemini: Deno.env.get('GEMINI_API_KEY') || undefined,
        openrouter: Deno.env.get('OPENROUTER_API_KEY') || undefined,
      }, {
        capability: wantsVision && images.length ? 'vision' : 'text',
        system: SOLUTION_SYSTEM,
        user,
        images: wantsVision ? images.slice(0, 3) : undefined,
        maxOutputTokens: Math.min(4000, Math.max(Number(conf.max_output_tokens) || 1200, 1800)),
        timeoutMs: conf.timeout_ms,
      });

      await markExhausted(supabase, result.exhaustedProviders);

      if (!result.ok) {
        const quota = result.code === 'quota';
        const rejected = result.code === 'rejected';
        const message = quota ? QUOTA_MESSAGE : rejected ? REJECTED_MESSAGE : UNAVAILABLE_MESSAGE;
        await supabase.from('ai_solutions').upsert({
          analysis_id: analysisId,
          check_id: checkId,
          input_hash: inputHash,
          status: quota ? 'quota' : 'failed',
          error_message: message,
        }, { onConflict: 'analysis_id,check_id,input_hash' });
        await logError(supabase, quota ? 'quota' : rejected ? 'rejected' : 'ai', result.message, analysisId);
        return json(quota ? 429 : rejected ? 502 : 503, { error: result.code, message });
      }

      let parsed;
      try {
        parsed = parseSolution(result.content);
      } catch {
        await logError(supabase, 'validation', 'invalid-model-output', analysisId);
        return json(502, { error: 'invalid-output', message: 'خروجی مدل قابل استفاده نبود. دوباره اجرا کنید.' });
      }

      const presented = presentSolution(parsed);

      const saved = await supabase.from('ai_solutions').upsert({
        analysis_id: analysisId,
        check_id: checkId,
        input_hash: inputHash,
        status: 'completed',
        result: presented,
        provider: result.provider,
        model: result.model,
        prompt_tokens: result.promptTokens,
        completion_tokens: result.completionTokens,
        error_message: null,
      }, { onConflict: 'analysis_id,check_id,input_hash' }).select('*').single();

      await supabase.from('ai_requests').insert({
        analysis_id: analysisId,
        check_id: checkId,
        guest_id: guest,
        provider: result.provider,
        model: result.model,
        capability: wantsVision && images.length ? 'vision' : 'text',
        status: 'ok',
        prompt_tokens: result.promptTokens,
        completion_tokens: result.completionTokens,
        latency_ms: Date.now() - started,
      });
      await supabase.from('ai_provider_status').update({
        requests_ok: ((providers.data ?? []).find((row) => row.provider === result.provider)?.requests_ok ?? 0) + 1,
        tokens_used: ((providers.data ?? []).find((row) => row.provider === result.provider)?.tokens_used ?? 0) + (result.promptTokens ?? 0) + (result.completionTokens ?? 0),
        failovers: ((providers.data ?? []).find((row) => row.provider === result.provider)?.failovers ?? 0) + result.failovers,
        updated_at: new Date().toISOString(),
      }).eq('provider', result.provider);

      return json(200, { ok: true, cached: false, solution: saved.data });
    }

    const owner = await requireOwner(req);
    if (!owner) return json(401, { error: 'unauthorized' });

    if (action === 'admin-dashboard') {
      const now = new Date();
      const startDay = new Date(now); startDay.setHours(0, 0, 0, 0);
      const startWeek = new Date(now.getTime() - 7 * 86400000);
      const startMonth = new Date(now.getTime() - 30 * 86400000);
      const all = await supabase.from('analyses').select('id,domain,status,overall_score,guest_id,user_id,created_at,issue_count');
      const rows = all.data ?? [];
      const solutions = await supabase.from('ai_solutions').select('id', { count: 'exact', head: true }).eq('status', 'completed');
      const requests = await supabase.from('ai_requests').select('provider,status,prompt_tokens,completion_tokens');
      const issues = await supabase.from('analysis_issues').select('title');
      const counts = new Map<string, number>();
      for (const issue of issues.data ?? []) counts.set(issue.title, (counts.get(issue.title) ?? 0) + 1);
      const topIssues = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([title, count]) => ({ title, count }));
      const scores = rows.map((row) => row.overall_score).filter((score): score is number => typeof score === 'number');
      return json(200, {
        total: rows.length,
        today: rows.filter((row) => new Date(row.created_at) >= startDay).length,
        week: rows.filter((row) => new Date(row.created_at) >= startWeek).length,
        month: rows.filter((row) => new Date(row.created_at) >= startMonth).length,
        domains: new Set(rows.map((row) => row.domain)).size,
        guests: rows.filter((row) => !row.user_id).length,
        success: rows.filter((row) => row.status === 'success').length,
        failed: rows.filter((row) => row.status === 'failed').length,
        solutions: solutions.count ?? 0,
        averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
        requests: requests.data?.length ?? 0,
        topIssues,
        recent: rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8),
        trend: rows.reduce<Record<string, number>>((acc, row) => {
          const day = row.created_at.slice(0, 10);
          acc[day] = (acc[day] ?? 0) + 1;
          return acc;
        }, {}),
      });
    }

    if (action === 'admin-analyses') {
      const page = Math.max(1, Number(body.page) || 1);
      const size = 20;
      let query = supabase.from('analyses').select('id,url,domain,created_at,overall_score,status,issue_count,guest_id', { count: 'exact' });
      if (clip(body.q, 120)) query = query.or(`url.ilike.%${clip(body.q, 120)}%,domain.ilike.%${clip(body.q, 120)}%`);
      if (clip(body.status, 20)) query = query.eq('status', clip(body.status, 20));
      if (typeof body.minScore === 'number') query = query.gte('overall_score', body.minScore);
      const sort = body.sort === 'score' ? 'overall_score' : 'created_at';
      const result = await query.order(sort, { ascending: false }).range((page - 1) * size, page * size - 1);
      return json(200, { rows: result.data ?? [], total: result.count ?? 0, page });
    }

    if (action === 'admin-analysis') {
      const id = clip(body.id, 80);
      const analysis = await supabase.from('analyses').select('*').eq('id', id).maybeSingle();
      const issues = await supabase.from('analysis_issues').select('*').eq('analysis_id', id);
      const solutions = await supabase.from('ai_solutions').select('check_id,status,result,provider,model,created_at').eq('analysis_id', id);
      return json(200, { analysis: analysis.data, issues: issues.data ?? [], solutions: solutions.data ?? [] });
    }

    if (action === 'admin-websites') {
      const rows = await supabase.from('websites').select('*').order('last_analyzed_at', { ascending: false }).limit(200);
      return json(200, { rows: rows.data ?? [] });
    }

    if (action === 'admin-ai') {
      const providers = await supabase.from('ai_provider_status').select('*').order('priority');
      const conf = await settings(supabase);
      const keys = {
        groq: Boolean(Deno.env.get('GROQ_API_KEY')),
        gemini: Boolean(Deno.env.get('GEMINI_API_KEY')),
        openrouter: Boolean(Deno.env.get('OPENROUTER_API_KEY')),
      };
      return json(200, { providers: providers.data ?? [], settings: conf, keys });
    }

    if (action === 'admin-save-ai') {
      const conf = await settings(supabase);
      const next = body.settings && typeof body.settings === 'object' ? body.settings as Record<string, unknown> : {};
      await supabase.from('admin_settings').update({
        solutions_enabled: next.solutions_enabled !== false,
        daily_limit: Math.min(200, Math.max(1, Number(next.daily_limit) || conf.daily_limit)),
        per_minute_limit: Math.min(30, Math.max(1, Number(next.per_minute_limit) || conf.per_minute_limit)),
        max_output_tokens: Math.min(4000, Math.max(200, Number(next.max_output_tokens) || conf.max_output_tokens)),
        timeout_ms: Math.min(60000, Math.max(5000, Number(next.timeout_ms) || conf.timeout_ms)),
        cycle_timezone: clip(next.cycle_timezone, 40) || conf.cycle_timezone,
        retention_days: Math.min(730, Math.max(7, Number(next.retention_days) || conf.retention_days)),
        updated_at: new Date().toISOString(),
      }).eq('id', 1);
      if (Array.isArray(body.providers)) {
        for (const item of body.providers) {
          const row = item as Record<string, unknown>;
          const provider = clip(row.provider, 20);
          const textModel = clip(row.text_model, 80);
          const visionModel = clip(row.vision_model, 80);
          if (!isAllowedModel(provider, textModel, 'text') || !isAllowedModel(provider, visionModel, 'vision')) {
            return json(400, { error: 'paid-or-unknown-model' });
          }
          await supabase.from('ai_provider_status').update({
            enabled: row.enabled !== false,
            priority: Math.min(3, Math.max(1, Number(row.priority) || 1)),
            text_model: textModel,
            vision_model: visionModel,
            updated_at: new Date().toISOString(),
          }).eq('provider', provider);
        }
      }
      await supabase.from('audit_logs').insert({ actor_id: owner.id, action: 'save-ai-settings', detail: 'updated' });
      return json(200, { ok: true });
    }

    if (action === 'admin-errors') {
      const rows = await supabase.from('error_logs').select('*').order('created_at', { ascending: false }).limit(100);
      return json(200, { rows: rows.data ?? [] });
    }

    if (action === 'admin-delete-analysis') {
      const id = clip(body.id, 80);
      if (body.confirm !== true) return json(400, { error: 'confirm-required' });
      await supabase.from('analyses').delete().eq('id', id);
      await supabase.from('audit_logs').insert({ actor_id: owner.id, action: 'delete-analysis', target: id });
      return json(200, { ok: true });
    }

    if (action === 'admin-export') {
      const rows = await supabase.from('analyses').select('id,url,domain,created_at,overall_score,status,issue_count').order('created_at', { ascending: false }).limit(1000);
      return json(200, { rows: rows.data ?? [] });
    }

    return json(400, { error: 'unknown-action' });
  } catch {
    await logError(supabase, 'system', 'unhandled');
    return json(500, { error: 'server-error' });
  }
});
