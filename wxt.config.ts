import { defineConfig } from 'wxt';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const googleClientId = process.env.WEBLENS_GOOGLE_CLIENT_ID?.trim();
if (googleClientId && !/^[a-z\d-]+\.apps\.googleusercontent\.com$/i.test(googleClientId)) {
  throw new Error('WEBLENS_GOOGLE_CLIENT_ID must be a Google OAuth client ID.');
}

// WebLens — افزونه تحلیل SEO/GEO/محتوا (Manifest V3)
export default defineConfig({
  modules: [],
  // WXT به‌صورت پیش‌فرض @ را به srcDir مپ می‌کند؛ با srcDir='src'، ایمپورت @/ به پوشه src اشاره می‌کند.
  srcDir: 'src',
  entrypointsDir: '../entrypoints',
  vite: () => ({
    plugins: [react(), tailwindcss()],
  }),
  manifest: {
    name: 'WebLens — وب‌لنز',
    short_name: 'WebLens',
    description: 'افزونه متن‌باز و کاملاً رایگان برای تحلیل SEO فنی، کیفیت محتوا و آمادگی GEO صفحات وب',
    version: '0.1.4',
    permissions: ['activeTab', 'sidePanel', 'storage', 'scripting', 'tabs', ...(googleClientId ? ['identity' as const] : [])],
    ...(googleClientId ? { oauth2: {
      client_id: googleClientId,
      scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
    } } : {}),
    host_permissions: ['http://*/*', 'https://*/*', 'https://openrouter.ai/*', 'https://www.googleapis.com/*',
      'https://searchconsole.googleapis.com/*', 'https://ssl.bing.com/*', 'https://api.openai.com/*',
      'https://raw.githubusercontent.com/*', 'https://chromeuxreport.googleapis.com/*', 'http://127.0.0.1/*'],
    action: {
      default_title: 'WebLens — تحلیل صفحه',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
