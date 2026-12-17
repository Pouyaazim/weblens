/** Required Chrome permissions for analyzing the active tab and local tools. */
export const REQUIRED_PERMISSIONS = ['activeTab', 'scripting', 'sidePanel', 'storage'] as const;

/** Loopback is required for the optional local crawler and probe. */
export const REQUIRED_HOST_PERMISSIONS = ['http://127.0.0.1/*'] as const;

export function requiredManifestPermissions() {
  return {
    permissions: [...REQUIRED_PERMISSIONS],
    host_permissions: [...REQUIRED_HOST_PERMISSIONS],
  };
}
