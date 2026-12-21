import { describe, expect, it } from 'vitest';
import { REQUIRED_PERMISSIONS, requiredManifestPermissions } from '@/constants/permissions';

describe('permission policy', () => {
  it('keeps required permissions to the analysis minimum', () => {
    expect(REQUIRED_PERMISSIONS).toEqual(['activeTab', 'scripting', 'sidePanel', 'storage']);
    expect(requiredManifestPermissions()).toEqual({
      permissions: ['activeTab', 'scripting', 'sidePanel', 'storage'],
      host_permissions: ['http://127.0.0.1/*', 'https://*.supabase.co/*'],
    });
  });

  it('does not declare optional host or service access', () => {
    const source = requiredManifestPermissions() as Record<string, unknown>;
    expect(source.optional_host_permissions).toBeUndefined();
    expect(JSON.stringify(source)).not.toMatch(/https:\/\/\*\/\*/);
    expect(JSON.stringify(source)).not.toMatch(/openrouter|googleapis|openai|bing/i);
  });
});
