/** Required Chrome permissions for analyzing the active tab and local tools. */
export const REQUIRED_PERMISSIONS = ['activeTab', 'scripting', 'sidePanel', 'storage'] as const;

/** Loopback برای کاوشگر محلی است. Supabase فقط برای ذخیرهٔ تحلیل و اجرای راهکار استفاده می‌شود. */
export const REQUIRED_HOST_PERMISSIONS = ['http://127.0.0.1/*', 'https://*.supabase.co/*'] as const;

export function requiredManifestPermissions() {
  return {
    permissions: [...REQUIRED_PERMISSIONS],
    host_permissions: [...REQUIRED_HOST_PERMISSIONS],
  };
}
