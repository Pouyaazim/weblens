/**
 * ساخت مستقیم فایل PDF چندصفحه‌ای A4 از HTML گزارش، بدون کتابخانهٔ خارجی و بدون وابستگی به دیالوگ چاپ مرورگر.
 * در پنل کناری کروم و فایرفاکس، `window.print()` پشتیبانی نمی‌شود؛ این ماژول بلوک‌های گزارش را صفحه به صفحه
 * دسته‌بندی و با فونت وزیرمتن رندر می‌کند و یک فایل واقعی `.pdf` دانلود می‌دهد.
 */

const A4_CSS_W = 794;
const A4_CSS_H = 1123;
const PAGE_PAD_Y = 36;
const INNER_H = A4_CSS_H - PAGE_PAD_Y * 2;
const SAFETY_GAP = 24;
const PDF_PT_W = 595.28;
const PDF_PT_H = 841.89;
const RENDER_SCALE = 2;

let fontCssCache: Promise<Record<string, string>> | null = null;

function stripInvalidXmlChars(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      code >= 0x10000
    ) {
      out += ch;
    }
  }
  return out;
}

function resolveExtensionAsset(path: string): string {
  const g = globalThis as {
    chrome?: { runtime?: { getURL?: (p: string) => string } };
    browser?: { runtime?: { getURL?: (p: string) => string } };
  };
  const getUrl = g.browser?.runtime?.getURL ?? g.chrome?.runtime?.getURL;
  try {
    return getUrl ? getUrl(path) : path;
  } catch {
    return path;
  }
}

async function fetchFontDataUrl(path: string): Promise<string | null> {
  try {
    const res = await fetch(resolveExtensionAsset(path));
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return `data:font/woff2;base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

function loadEmbeddedFonts(): Promise<Record<string, string>> {
  if (!fontCssCache) {
    fontCssCache = (async () => {
      const entries = await Promise.all([
        fetchFontDataUrl('/fonts/Vazirmatn-Regular.woff2'),
        fetchFontDataUrl('/fonts/Vazirmatn-Bold.woff2'),
      ]);
      const map: Record<string, string> = {};
      if (entries[0]) map['/fonts/Vazirmatn-Regular.woff2'] = entries[0];
      if (entries[1]) map['/fonts/Vazirmatn-Bold.woff2'] = entries[1];
      return map;
    })();
  }
  return fontCssCache;
}

interface MeasuredUnit {
  node: HTMLElement;
  height: number;
  marginTop: number;
  isHeading: boolean;
}

function outerMetrics(el: HTMLElement, win: Window): { height: number; marginTop: number } {
  const rect = el.getBoundingClientRect();
  const cs = win.getComputedStyle(el);
  const mt = parseFloat(cs.marginTop) || 0;
  const mb = parseFloat(cs.marginBottom) || 0;
  return { height: Math.ceil(rect.height + mb), marginTop: Math.ceil(mt) };
}

function isHtmlEl(el: Element): el is HTMLElement {
  return 'style' in el;
}

/** باز کردن ظروف بزرگ (`.stack`، `.appendix` و جداول بلند) به واحدهای مستقل قابل صفحه‌بندی. */
function collectUnits(wrap: HTMLElement, doc: Document, win: Window): MeasuredUnit[] {
  const maxContentH = INNER_H - SAFETY_GAP;
  const units: MeasuredUnit[] = [];

  const pushElement = (el: HTMLElement, extraMarginTop?: number) => {
    const m = outerMetrics(el, win);
    const clone = el.cloneNode(true) as HTMLElement;
    const mt = extraMarginTop ?? m.marginTop;
    units.push({
      node: clone,
      height: m.height,
      marginTop: mt,
      isHeading: el.tagName === 'H2' || el.tagName === 'H3',
    });
  };

  const processChild = (child: HTMLElement) => {
    if (child.classList.contains('foot')) {
      return;
    }
    if (child.classList.contains('stack')) {
      const kids = [...child.children].filter(isHtmlEl);
      kids.forEach((kid, idx) => pushElement(kid, idx === 0 ? 0 : 10));
      return;
    }
    if (child.classList.contains('appendix')) {
      const kids = [...child.children].filter(isHtmlEl);
      kids.forEach((kid) => processChild(kid));
      return;
    }
    if (child.tagName === 'TABLE') {
      const totalM = outerMetrics(child, win);
      if (totalM.height + totalM.marginTop <= maxContentH) {
        pushElement(child);
        return;
      }
      const thead = child.querySelector('thead');
      const headH = thead ? Math.ceil(thead.getBoundingClientRect().height) : 0;
      const rows = [...child.querySelectorAll('tbody > tr')].filter(isHtmlEl);
      if (rows.length === 0) {
        pushElement(child);
        return;
      }
      let batch: HTMLElement[] = [];
      let batchH = headH + 4;
      const flushBatch = (first: boolean) => {
        if (!batch.length) return;
        const subTable = doc.createElement('table');
        if (thead) subTable.appendChild(thead.cloneNode(true));
        const tb = doc.createElement('tbody');
        for (const r of batch) tb.appendChild(r.cloneNode(true));
        subTable.appendChild(tb);
        units.push({ node: subTable, height: batchH, marginTop: first ? totalM.marginTop : 8, isHeading: false });
        batch = [];
        batchH = headH + 4;
      };
      let first = true;
      for (const row of rows) {
        const rh = Math.ceil(row.getBoundingClientRect().height);
        if (batch.length > 0 && batchH + rh > maxContentH) {
          flushBatch(first);
          first = false;
        }
        batch.push(row);
        batchH += rh;
      }
      flushBatch(first);
      return;
    }
    pushElement(child);
  };

  for (const child of [...wrap.children]) {
    if (isHtmlEl(child)) processChild(child);
  }
  return units;
}

/** دسته‌بندی واحدها در صفحات مجزای A4 بدون نصف شدن هیچ کارت و بدون تنها ماندن تیتر در انتهای صفحه. */
function paginateUnits(units: MeasuredUnit[], doc: Document): HTMLElement[][] {
  if (units.length === 0) return [[doc.createElement('div')]];
  const budget = INNER_H - SAFETY_GAP;
  const pages: HTMLElement[][] = [];
  let current: HTMLElement[] = [];
  let used = 0;

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u) continue;
    const topGap = current.length === 0 ? 0 : u.marginTop;
    const next = u.isHeading ? units[i + 1] : undefined;
    const keepWithNext = next ? (next.marginTop || 8) + Math.min(next.height, 220) : 0;

    if (current.length > 0 && used + topGap + u.height + keepWithNext > budget) {
      pages.push(current);
      current = [];
      used = 0;
    }

    const gap = current.length === 0 ? 0 : u.marginTop;
    u.node.style.marginTop = `${gap}px`;
    for (const img of u.node.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? '';
      if (/^https?:/i.test(src)) img.remove();
    }
    current.push(u.node);
    used += gap + u.height;
  }

  if (current.length > 0) pages.push(current);
  return pages;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const raw = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function renderPageJpeg(
  nodes: HTMLElement[],
  doc: Document,
  css: string,
  pageIndex: number,
  pageCount: number,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const pageWrap = doc.createElement('div');
  pageWrap.className = 'wrap';
  pageWrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  for (const node of nodes) pageWrap.appendChild(node);

  const xml = stripInvalidXmlChars(new XMLSerializer().serializeToString(pageWrap));
  const pageText = pageCount > 1
    ? ` · صفحهٔ ${(pageIndex + 1).toLocaleString('fa')} از ${pageCount.toLocaleString('fa')}`
    : '';
  const footer = `<div style="position:absolute;bottom:12px;left:28px;right:28px;text-align:center;color:#4b6283;font:11px/1.4 Vazirmatn,Tahoma,sans-serif">ساخته‌شده با افزونهٔ وب‌لنز · weblens.ir${pageText}</div>`;

  const safeCss = css.replace(/\]\]>/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${A4_CSS_W}" height="${A4_CSS_H}">
<style><![CDATA[${safeCss}
.wrap { max-width: none !important; width: ${A4_CSS_W}px !important; padding: 0 28px !important; margin: 0 !important; }
]]></style>
<foreignObject x="0" y="0" width="${A4_CSS_W}" height="${A4_CSS_H}">
  <div xmlns="http://www.w3.org/1999/xhtml" lang="fa" dir="rtl" style="position:relative;width:${A4_CSS_W}px;height:${A4_CSS_H}px;padding:${PAGE_PAD_Y}px 0;background:#ffffff;color:#182e50;font:14px/1.85 Vazirmatn,Tahoma,'Segoe UI',sans-serif;box-sizing:border-box;overflow:hidden;">
    ${xml}
    ${footer}
  </div>
</foreignObject>
</svg>`;

  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('SVG page render failed'));
    img.src = url;
  });
  if (typeof img.decode === 'function') {
    await img.decode().catch(() => undefined);
  }

  const width = A4_CSS_W * RENDER_SCALE;
  const height = A4_CSS_H * RENDER_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.scale(RENDER_SCALE, RENDER_SCALE);
  ctx.drawImage(img, 0, 0);
  return { bytes: dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)), width, height };
}

/** بسته‌بندی صفحات JPEG در یک باینری استاندارد PDF 1.4 با اندازهٔ دقیق A4. */
export function buildPdfFromJpegPages(pages: Array<{ bytes: Uint8Array; width: number; height: number }>): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (part: Uint8Array | string) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  const totalObjs = 2 + pages.length * 3;
  const offsets = new Array<number>(totalObjs + 1).fill(0);

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xff, 0xff, 0xff, 0xff, 0x0a]));

  offsets[1] = length;
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  offsets[2] = length;
  push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((page, i) => {
    const pageId = 3 + i * 3;
    const imgId = pageId + 1;
    const contentId = pageId + 2;

    offsets[pageId] = length;
    push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PT_W} ${PDF_PT_H}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    offsets[imgId] = length;
    push(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`,
    );
    push(page.bytes);
    push('\nendstream\nendobj\n');

    const stream = enc.encode(`q ${PDF_PT_W} 0 0 ${PDF_PT_H} 0 0 cm /Im0 Do Q`);
    offsets[contentId] = length;
    push(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n`);
    push(stream);
    push('\nendstream\nendobj\n');
  });

  const xrefStart = length;
  push(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjs; id++) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const part of chunks) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

/** تبدیل سند HTML گزارش به بایت‌های فایل PDF. */
export async function htmlToPdfBytes(html: string): Promise<Uint8Array<ArrayBuffer>> {
  const fonts = await loadEmbeddedFonts();
  let inlinedHtml = html;
  for (const [fontPath, dataUrl] of Object.entries(fonts)) {
    inlinedHtml = inlinedHtml.split(`url('${fontPath}')`).join(`url('${dataUrl}')`);
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('scrolling', 'no');
  Object.assign(iframe.style, {
    position: 'fixed',
    left: '-9999px',
    top: '0',
    width: `${A4_CSS_W}px`,
    height: `${A4_CSS_H}px`,
    border: '0',
    overflow: 'hidden',
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) throw new Error('Report iframe document unavailable');
    doc.open();
    doc.write(inlinedHtml);
    doc.close();

    const stylePatch = doc.createElement('style');
    stylePatch.textContent = `html, body { margin: 0 !important; padding: 0 !important; width: ${A4_CSS_W}px !important; overflow: hidden !important; background: #ffffff !important; } .wrap { max-width: none !important; width: ${A4_CSS_W}px !important; padding: 0 28px !important; margin: 0 !important; }`;
    doc.head.appendChild(stylePatch);

    const fontsReady = doc.fonts?.ready ?? Promise.resolve();
    await Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, 1200))]);
    await new Promise((resolve) => setTimeout(resolve, 30));

    const wrap = (doc.querySelector('.wrap') ?? doc.body) as HTMLElement;
    const css = [...doc.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
    const units = collectUnits(wrap, doc, win);
    const pageNodes = paginateUnits(units, doc);

    const pages: Array<{ bytes: Uint8Array; width: number; height: number }> = [];
    for (const [i, nodes] of pageNodes.entries()) {
      pages.push(await renderPageJpeg(nodes, doc, css, i, pageNodes.length));
    }
    return buildPdfFromJpegPages(pages);
  } finally {
    iframe.remove();
  }
}

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function openPrintableTabFallback(html: string) {
  const withPrintBar = html.replace(
    '<div class="wrap">',
    `<div style="max-width:880px;margin:14px auto 0;padding:0 22px;display:flex;justify-content:flex-end" class="no-print"><button onclick="window.print()" style="padding:8px 16px;border-radius:10px;border:0;background:#438fc5;color:#fff;font:700 13px Vazirmatn,Tahoma,sans-serif;cursor:pointer">ذخیره به عنوان PDF / چاپ</button></div><style>@media print{.no-print{display:none!important}}</style><div class="wrap">`,
  );
  const blob = new Blob([withPrintBar], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** ساخت و دانلود مستقیم فایل PDF از HTML گزارش (با fallback باز کردن تب چاپ در محیط‌های بدون Canvas). */
export async function downloadPdfFromHtml(html: string, filename = 'weblens-report.pdf'): Promise<void> {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  try {
    const pdfBytes = await htmlToPdfBytes(html);
    triggerBlobDownload(safeName, new Blob([pdfBytes], { type: 'application/pdf' }));
  } catch {
    openPrintableTabFallback(html);
  }
}
