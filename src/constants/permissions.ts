/** Required Chrome permissions for page analysis. Optional hosts are requested only when a feature needs them. */
export const REQUIRED_PERMISSIONS = ['activeTab', 'scripting', 'sidePanel', 'storage'] as const;

/** Loopback is required for the local crawler and local fixture pages. */
export const REQUIRED_HOST_PERMISSIONS = ['http://127.0.0.1/*'] as const;

/** Broad site access is optional and limited to the origin the user actually analyzes. */
export const OPTIONAL_HOST_PATTERNS = ['http://*/*', 'https://*/*'] as const;

export const SERVICE_ORIGINS = {
  openrouter: 'https://openrouter.ai/*',
  pagespeed: 'https://www.googleapis.com/*',
  searchConsole: 'https://searchconsole.googleapis.com/*',
  googleAuth: 'https://oauth2.googleapis.com/*',
  bing: 'https://ssl.bing.com/*',
  openai: 'https://api.openai.com/*',
  schemaVocabulary: 'https://raw.githubusercontent.com/*',
  crux: 'https://chromeuxreport.googleapis.com/*',
} as const;

export type ServiceOrigin = keyof typeof SERVICE_ORIGINS;

export function requiredManifestPermissions() {
  return {
    permissions: [...REQUIRED_PERMISSIONS],
    host_permissions: [...REQUIRED_HOST_PERMISSIONS],
    optional_host_permissions: [...OPTIONAL_HOST_PATTERNS, ...Object.values(SERVICE_ORIGINS)],
  };
}
