const SUPABASE_URL = window.WEBLENS_SUPABASE_URL || '';
const SUPABASE_ANON = window.WEBLENS_SUPABASE_ANON_KEY || '';
const TOKEN_KEY = 'weblens.owner.session';

const login = document.getElementById('login');
const app = document.getElementById('app');
const view = document.getElementById('view');
const loginError = document.getElementById('loginError');

function token() { return sessionStorage.getItem(TOKEN_KEY) || ''; }

async function api(action, payload = {}) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/weblens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${token()}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'request-failed');
  return body;
}

function showApp() {
  login.hidden = true;
  app.hidden = false;
}

document.getElementById('loginBtn').onclick = async () => {
  loginError.hidden = true;
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON },
      body: JSON.stringify({
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      }),
    });
    const body = await response.json();
    if (!response.ok || !body.access_token) throw new Error('ورود انجام نشد.');
    sessionStorage.setItem(TOKEN_KEY, body.access_token);
    await api('admin-dashboard');
    showApp();
    await render('dashboard');
  } catch (error) {
    sessionStorage.removeItem(TOKEN_KEY);
    loginError.hidden = false;
    loginError.textContent = error instanceof Error ? error.message : 'ورود انجام نشد.';
  }
};

document.getElementById('logoutBtn').onclick = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  location.reload();
};

document.querySelectorAll('nav button[data-view]').forEach((button) => {
  button.onclick = () => void render(button.getAttribute('data-view'));
});

async function render(name) {
  view.textContent = 'در حال خواندن...';
  try {
    if (name === 'dashboard') {
      const data = await api('admin-dashboard');
      const days = Object.entries(data.trend || {}).slice(-14);
      const max = Math.max(1, ...days.map((item) => item[1]));
      view.innerHTML = `
        <h2>داشبورد</h2>
        <p>کل آنالیزها: ${data.total} · امروز: ${data.today} · هفته: ${data.week} · ماه: ${data.month}</p>
        <p>دامنه‌ها: ${data.domains} · مهمان: ${data.guests} · موفق: ${data.success} · ناموفق: ${data.failed}</p>
        <p>راهکارها: ${data.solutions} · درخواست هوش مصنوعی: ${data.requests} · میانگین امتیاز: ${data.averageScore ?? '—'}</p>
        <div class="bars">${days.map((item) => `<i title="${item[0]}" style="height:${Math.round((item[1] / max) * 80)}px"></i>`).join('')}</div>
        <h3>پرتکرارترین مشکلات</h3>
        <ul>${(data.topIssues || []).map((item) => `<li>${escapeHtml(item.title)} · ${item.count}</li>`).join('')}</ul>`;
      return;
    }
    if (name === 'analyses') {
      view.innerHTML = `<h2>آنالیزها</h2>
        <input id="q" placeholder="جست‌وجوی دامنه یا آدرس" />
        <button id="searchBtn" type="button">جست‌وجو</button>
        <button id="csvBtn" type="button">CSV</button>
        <button id="xlsBtn" type="button">Excel</button>
        <div id="list"></div>`;
      const load = async () => {
        const data = await api('admin-analyses', { q: document.getElementById('q').value, page: 1 });
        document.getElementById('list').innerHTML = table(data.rows, ['domain', 'url', 'created_at', 'overall_score', 'status', 'issue_count']);
      };
      document.getElementById('searchBtn').onclick = () => void load();
      document.getElementById('csvBtn').onclick = () => void downloadExport('csv');
      document.getElementById('xlsBtn').onclick = () => void downloadExport('xls');
      await load();
      return;
    }
    if (name === 'websites') {
      const data = await api('admin-websites');
      view.innerHTML = `<h2>وب‌سایت‌ها</h2>${table(data.rows, ['domain', 'analysis_count', 'first_analyzed_at', 'last_analyzed_at', 'last_score'])}`;
      return;
    }
    if (name === 'ai') {
      const data = await api('admin-ai');
      view.innerHTML = `<h2>هوش مصنوعی</h2>
        <p class="muted">کلید موجود: Groq ${data.keys.groq ? 'بله' : 'خیر'} · Gemini ${data.keys.gemini ? 'بله' : 'خیر'} · OpenRouter ${data.keys.openrouter ? 'بله' : 'خیر'}</p>
        ${(data.providers || []).map((row) => `<p>${row.provider} · اولویت ${row.priority} · ${row.enabled ? 'فعال' : 'غیرفعال'} · ${escapeHtml(row.text_model)} · موفق ${row.requests_ok} · ناموفق ${row.requests_fail}</p>`).join('')}
        <label>سقف روزانه <input id="daily" type="number" value="${data.settings.daily_limit}" /></label>
        <label>سقف دقیقه‌ای <input id="minute" type="number" value="${data.settings.per_minute_limit}" /></label>
        <label><input id="enabled" type="checkbox" ${data.settings.solutions_enabled ? 'checked' : ''} /> بخش راهکار فعال باشد</label>
        <button id="saveAi" type="button">ذخیره تنظیمات</button>`;
      document.getElementById('saveAi').onclick = async () => {
        await api('admin-save-ai', {
          settings: {
            daily_limit: Number(document.getElementById('daily').value),
            per_minute_limit: Number(document.getElementById('minute').value),
            solutions_enabled: document.getElementById('enabled').checked,
          },
          providers: data.providers,
        });
        await render('ai');
      };
      return;
    }
    if (name === 'errors') {
      const data = await api('admin-errors');
      view.innerHTML = `<h2>خطاها</h2>${table(data.rows, ['created_at', 'kind', 'analysis_id', 'message'])}`;
    }
  } catch {
    view.textContent = 'دسترسی مجاز نیست یا خواندن اطلاعات انجام نشد.';
  }
}

function table(rows, keys) {
  if (!rows?.length) return '<p class="muted">موردی ثبت نشده است.</p>';
  return `<table><thead><tr>${keys.map((key) => `<th>${key}</th>`).join('')}</tr></thead><tbody>${
    rows.map((row) => `<tr>${keys.map((key) => `<td>${escapeHtml(String(row[key] ?? ''))}</td>`).join('')}</tr>`).join('')
  }</tbody></table>`;
}

async function downloadExport(kind) {
  const data = await api('admin-export');
  const keys = ['id', 'url', 'domain', 'created_at', 'overall_score', 'status', 'issue_count'];
  const lines = [keys.join(','), ...data.rows.map((row) => keys.map((key) => `"${String(row[key] ?? '').replace(/"/g, '""')}"`).join(','))];
  const blob = new Blob([lines.join('\n')], { type: kind === 'xls' ? 'application/vnd.ms-excel' : 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = kind === 'xls' ? 'weblens-analyses.xls' : 'weblens-analyses.csv';
  link.click();
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

if (!SUPABASE_URL || !SUPABASE_ANON) {
  loginError.hidden = false;
  loginError.textContent = 'پیکربندی Supabase در فایل admin-config.js وارد نشده است.';
}
