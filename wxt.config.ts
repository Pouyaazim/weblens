import { defineConfig } from 'wxt';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { REQUIRED_HOST_PERMISSIONS, REQUIRED_PERMISSIONS } from './src/constants/permissions';

const googleClientId = process.env.WEBLENS_GOOGLE_CLIENT_ID?.trim();
if (googleClientId && !/^[a-z\d-]+\.apps\.googleusercontent\.com$/i.test(googleClientId)) {
  throw new Error('WEBLENS_GOOGLE_CLIENT_ID must be a Google OAuth client ID.');
}

const VERSION = '0.3.0';

// WebLens — افزونه تحلیل SEO/GEO/محتوا (Manifest V3)
export default defineConfig({
  modules: [],
  // WXT به‌صورت پیش‌فرض @ را به srcDir مپ می‌کند؛ با srcDir='src'، ایمپورت @/ به پوشه src اشاره می‌کند.
  srcDir: 'src',
  entrypointsDir: '../entrypoints',
  vite: () => ({
    plugins: [react(), tailwindcss()],
  }),
  // هشدار data_collection_permissions فایرفاکس برای افزونهٔ فعلی لازم نیست.
  suppressWarnings: {
    firefoxDataCollection: true,
  },
  manifest: ({ browser }) => {
    const permissions = REQUIRED_PERMISSIONS.filter((permission) =>
      browser === 'firefox' ? permission !== 'sidePanel' : true,
    );
    return {
      name: 'WebLens — وب‌لنز',
      short_name: 'WebLens',
      description: 'افزونه متن‌باز و کاملاً رایگان برای تحلیل SEO فنی، کیفیت محتوا و آمادگی GEO صفحات وب',
      version: VERSION,
      permissions: [...permissions, ...(googleClientId ? ['identity' as const] : [])],
      ...(googleClientId ? { oauth2: {
        client_id: googleClientId,
        scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
      } } : {}),
      host_permissions: [...REQUIRED_HOST_PERMISSIONS],
      action: {
        default_title: 'WebLens — تحلیل صفحه',
      },
      side_panel: {
        default_path: 'sidepanel.html',
      },
      ...(browser === 'firefox' ? {
        browser_specific_settings: {
          gecko: {
            id: 'weblens@weblens.ir',
            strict_min_version: '109.0',
          },
        },
      } : {}),
    };
  },
});
