import { formatScore } from '@/utils/format';
import { hasPersian, SEVERITY_FA, type PlainFinding } from './plain';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

const CSS = `
@font-face { font-family: 'Vazirmatn'; src: url('/fonts/Vazirmatn-Regular.woff2') format('woff2'); font-weight: 400; }
@font-face { font-family: 'Vazirmatn'; src: url('/fonts/Vazirmatn-Bold.woff2') format('woff2'); font-weight: 700; }
@page { size: A4; margin: 14mm 12mm; }
:root {
  --paper: #eaf6ff; --surface: #ffffff; --line: #d5ecfc; --line-strong: #a9d8f5;
  --ink: #182e50; --muted: #4b6283; --accent: #2b6493; --btn: #438fc5;
  --ok: #17704d; --ok-soft: #e3f6ee; --warn: #8a5a00; --warn-soft: #fff3dc; --bad: #b3354a; --bad-soft: #fde7ea;
}
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 14px/1.85 Vazirmatn, Tahoma, 'Segoe UI', sans-serif; }
.wrap { max-width: 880px; margin: 0 auto; padding: 28px 22px 40px; }
.ltr { direction: ltr; unicode-bidi: isolate; }
code, .mono { font-family: Consolas, 'Cascadia Mono', Vazirmatn, Tahoma, monospace; font-size: 12px; unicode-bidi: plaintext; }
.evidence code { display: block; white-space: pre-wrap; text-align: start; }
.head { background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: 20px 22px; }
.brand { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--accent); font-weight: 700; }
.brand span { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; }
.brand svg { width: 26px; height: 26px; }
.brand small { color: var(--muted); font-weight: 400; font-size: 12px; }
.kicker { margin: 16px 0 2px; color: var(--btn); font-size: 12px; font-weight: 700; }
h1 { margin: 0; font-size: 22px; line-height: 1.5; }
.url { margin: 4px 0 0; color: var(--muted); font-size: 12px; word-break: break-all; }
.meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.chip { display: inline-block; padding: 2px 10px; border-radius: 999px; background: var(--paper); border: 1px solid var(--line); color: var(--muted); font-size: 11.5px; }
h2 { margin: 28px 0 10px; font-size: 16px; display: flex; align-items: center; gap: 8px; }
h2::before { content: ''; width: 6px; height: 18px; border-radius: 3px; background: var(--btn); }
h3 { margin: 0 0 4px; font-size: 14px; }
p { margin: 0; }
.muted { color: var(--muted); font-size: 12.5px; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; break-inside: avoid; page-break-inside: avoid; }
.stack > * + * { margin-top: 10px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.score { text-align: center; }
.score b { display: block; font-size: 30px; line-height: 1.2; }
.score .bar { height: 6px; margin-top: 8px; border-radius: 99px; background: var(--line); overflow: hidden; }
.score .bar i { display: block; height: 100%; border-radius: inherit; }
.tone-ok b { color: var(--ok); } .tone-ok .bar i { background: #3cc48d; }
.tone-warn b { color: var(--warn); } .tone-warn .bar i { background: #f6b93b; }
.tone-bad b { color: var(--bad); } .tone-bad .bar i { background: #f0616d; }
.count b { font-size: 24px; display: block; }
.count.ok b { color: var(--ok); } .count.warn b { color: var(--warn); } .count.bad b { color: var(--bad); }
.pill { display: inline-block; padding: 1px 9px; border-radius: 8px; font-size: 11px; font-weight: 700; }
.pill.bad { background: var(--bad-soft); color: var(--bad); }
.pill.warn { background: var(--warn-soft); color: var(--warn); }
.pill.ok { background: var(--ok-soft); color: var(--ok); }
.pill.info { background: var(--paper); color: var(--accent); }
.finding { border-inline-start: 4px solid var(--btn); }
.finding.sev-critical, .finding.sev-high { border-inline-start-color: #f0616d; }
.finding.sev-medium { border-inline-start-color: #f6b93b; }
.finding-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }
.finding-head h3 { flex: 1 1 260px; margin: 0; }
.row { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; padding: 6px 0; border-top: 1px dashed var(--line); }
.row:first-of-type { border-top: 0; }
.row > span { color: var(--muted); font-size: 12px; font-weight: 700; }
.row.fix { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; margin: 4px 0; }
.row.fix > span { color: var(--accent); }
.seen { margin-top: 6px; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.passed { display: flex; flex-wrap: wrap; gap: 6px; }
.passed span { padding: 2px 10px; border-radius: 999px; background: var(--ok-soft); color: var(--ok); font-size: 12px; }
.evidence { margin: 0; padding: 0; list-style: none; }
.evidence li { overflow-wrap: anywhere; text-align: start; unicode-bidi: plaintext; }
ul.list { margin: 6px 0 0; padding-inline-start: 18px; }
ul.list li { margin: 2px 0; }
ol.steps { margin: 6px 0 0; padding-inline-start: 20px; }
ol.steps li { margin: 4px 0; }
table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; font-size: 12.5px; }
th, td { padding: 8px 10px; text-align: right; vertical-align: top; border-bottom: 1px solid var(--line); }
th { background: var(--paper); color: var(--accent); font-size: 12px; }
tr { break-inside: avoid; }
blockquote { margin: 6px 0; padding: 6px 10px; border-inline-start: 3px solid var(--line-strong); background: var(--paper); border-radius: 6px; }
.appendix section { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; margin-top: 8px; break-inside: avoid; }
.foot { margin-top: 30px; text-align: center; color: var(--muted); font-size: 11.5px; }
@media print { body { background: #fff; } .wrap { padding: 0; max-width: none; } .head { border-color: var(--line-strong); } }
@media (max-width: 560px) { .grid-2 { grid-template-columns: 1fr; } .row { grid-template-columns: 1fr; gap: 2px; } }
`;

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="14" cy="14" r="9" fill="#d5ecfc" stroke="#2b6493" stroke-width="3"/><path d="M20.5 20.5 28 28" stroke="#2b6493" stroke-width="3.4" stroke-linecap="round"/><path d="M10 11.5a5 5 0 0 1 4-3" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`;

export interface DocumentOptions {
  kicker: string;
  title: string;
  url?: string;
  meta?: string[];
  body: string;
}

/** قالب مشترک همهٔ خروجی‌های HTML و PDF. */
export function reportDocument({ kicker, title, url, meta = [], body }: DocumentOptions): string {
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(kicker)} — ${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header class="head">
  <div class="brand"><span>${LOGO}وب‌لنز</span><small>تحلیل سئو، محتوا و GEO</small></div>
  <p class="kicker">${escapeHtml(kicker)}</p>
  <h1>${escapeHtml(title)}</h1>
  ${url ? `<p class="url ltr">${escapeHtml(url)}</p>` : ''}
  ${meta.length ? `<div class="meta">${meta.map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join('')}</div>` : ''}
</header>
${body}
<p class="foot">این گزارش با افزونهٔ وب‌لنز ساخته شده است · weblens.ir</p>
</div>
</body>
</html>`;
}

export function toneOf(score: number | null): 'ok' | 'warn' | 'bad' {
  if (score === null) return 'warn';
  return score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad';
}

export function scoreCards(items: Array<{ label: string; value: number | null }>): string {
  return `<div class="grid">${items.map(({ label, value }) => {
    const width = value === null ? 0 : Math.max(0, Math.min(100, value));
    return `<div class="card score tone-${toneOf(value)}"><b>${value === null ? '—' : formatScore(value)}</b><span class="muted">${escapeHtml(label)}</span><div class="bar"><i style="width:${width}%"></i></div></div>`;
  }).join('')}</div>`;
}

export function countCards(items: Array<{ label: string; value: number; tone: 'ok' | 'warn' | 'bad' | 'info' }>): string {
  return `<div class="grid">${items.map(({ label, value, tone }) =>
    `<div class="card count ${tone}" style="text-align:center"><b>${value.toLocaleString('fa')}</b><span class="muted">${escapeHtml(label)}</span></div>`).join('')}</div>`;
}

export function severityTone(severity: PlainFinding['severity']): 'bad' | 'warn' | 'info' {
  return severity === 'critical' || severity === 'high' ? 'bad' : severity === 'medium' ? 'warn' : 'info';
}

export function statusTone(status: PlainFinding['status']): 'bad' | 'warn' | 'ok' | 'info' {
  return status === 'fail' ? 'bad' : status === 'warning' ? 'warn' : status === 'pass' ? 'ok' : 'info';
}

export function findingCard(finding: PlainFinding, index?: number): string {
  const sample = finding.evidence.find(Boolean);
  return `<article class="card finding sev-${finding.severity}">
  <div class="finding-head">
    <h3>${index ? `${index.toLocaleString('fa')}. ` : ''}${escapeHtml(finding.title)}</h3>
    <span class="pill ${severityTone(finding.severity)}">${SEVERITY_FA[finding.severity]}</span>
  </div>
  <div class="row"><span>مشکل</span><p>${escapeHtml(finding.problem)}</p></div>
  ${finding.fix ? `<div class="row fix"><span>راه‌حل</span><p>${escapeHtml(finding.fix)}</p></div>` : ''}
  ${sample ? `<p class="seen">در صفحه: ${hasPersian(sample) ? `<span dir="auto">${escapeHtml(sample)}</span>` : `<code dir="auto">${escapeHtml(sample)}</code>`}</p>` : ''}
</article>`;
}

export function section(title: string, content: string): string {
  return content.trim() ? `<h2>${escapeHtml(title)}</h2>${content}` : '';
}

/** چاپ گزارش در یک iframe جدا، بعد از بارگذاری فونت، بدون چاپ خود پنل افزونه. */
export function printHtml(html: string) {
  const iframe = document.createElement('iframe');
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    win.focus();
    win.print();
    setTimeout(() => iframe.remove(), 1000);
  };
  const fonts = doc.fonts?.ready ?? Promise.resolve();
  void Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1500))]).then(print);
}
