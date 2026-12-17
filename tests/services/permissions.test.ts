import { describe, expect, it } from 'vitest';
import {
  OPTIONAL_HOST_PATTERNS,
  REQUIRED_PERMISSIONS,
  SERVICE_ORIGINS,
  requiredManifestPermissions,
} from '@/constants/permissions';
import { nextAccessDecision } from '@/services/permissions';

describe('permission policy', () => {
  it('keeps required permissions to the analysis minimum', () => {
    expect(REQUIRED_PERMISSIONS).toEqual(['activeTab', 'scripting', 'sidePanel', 'storage']);
    expect(requiredManifestPermissions().host_permissions).toEqual(['http://127.0.0.1/*']);
    expect(OPTIONAL_HOST_PATTERNS).toContain('https://*/*');
    expect(SERVICE_ORIGINS.openrouter).toBe('https://openrouter.ai/*');
  });

  it('does not re-request access for the current page when temporary access is enough', () => {
    expect(nextAccessDecision({
      url: 'https://example.com/a',
      activeTabUrl: 'https://example.com/a',
      hasOriginAccess: false,
      activeTabLikelyGranted: true,
    })).toEqual({ action: 'proceed', requestOrigin: false });
  });

  it('asks only for the site being analyzed when the URL is different', () => {
    expect(nextAccessDecision({
      url: 'https://shop.example.com/item',
      activeTabUrl: 'https://example.com/a',
      hasOriginAccess: false,
      activeTabLikelyGranted: true,
    })).toEqual({ action: 'request-origin', origin: 'https://shop.example.com/*' });
  });

  it('does not ask again when that site was already granted', () => {
    expect(nextAccessDecision({
      url: 'https://shop.example.com/item',
      activeTabUrl: 'https://example.com/a',
      hasOriginAccess: true,
      activeTabLikelyGranted: false,
    })).toEqual({ action: 'proceed', requestOrigin: false });
  });

  it('does not treat reports or settings as a site-permission problem', () => {
    expect(nextAccessDecision({
      url: '',
      activeTabUrl: null,
      hasOriginAccess: false,
      activeTabLikelyGranted: false,
    })).toEqual({ action: 'invalid-url' });
  });
});
