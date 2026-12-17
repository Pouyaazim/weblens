import { defineConfig } from 'wxt';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { OPTIONAL_HOST_PATTERNS, REQUIRED_HOST_PERMISSIONS, REQUIRED_PERMISSIONS, SERVICE_ORIGINS } from './src/constants/permissions';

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
    permissions: [...REQUIRED_PERMISSIONS, ...(googleClientId ? ['identity' as const] : [])],
    ...(googleClientId ? { oauth2: {
      client_id: googleClientId,
      scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
    } } : {}),
    host_permissions: [...REQUIRED_HOST_PERMISSIONS],
    optional_host_permissions: [...OPTIONAL_HOST_PATTERNS, ...Object.values(SERVICE_ORIGINS)],
    action: {
      default_title: 'WebLens — تحلیل صفحه',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
