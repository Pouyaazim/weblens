import { describe, expect, it } from 'vitest';
import { isHttpUrl, normalizeHttpUrl, originAccessPattern, samePageUrl } from '@/utils/url';

describe('URL helpers', () => {
  it('rejects an empty address', () => {
    expect(normalizeHttpUrl('')).toBeNull();
    expect(normalizeHttpUrl('   ')).toBeNull();
  });

  it('adds https when the protocol is omitted', () => {
    expect(normalizeHttpUrl('example.com/path')).toBe('https://example.com/path');
  });

  it('accepts only http and https', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('http://example.com')).toBe(true);
    expect(isHttpUrl('chrome://extensions')).toBe(false);
    expect(normalizeHttpUrl('javascript:alert(1)')).toBeNull();
  });

  it('limits access to the requested host', () => {
    expect(originAccessPattern('https://shop.example.com/a')).toBe('https://shop.example.com/*');
    expect(originAccessPattern('http://127.0.0.1:3000/x')).toBe('http://127.0.0.1:3000/*');
  });

  it('treats hash and trailing slash as the same page', () => {
    expect(samePageUrl('https://example.com/a#top', 'https://example.com/a')).toBe(true);
    expect(samePageUrl('https://example.com/a', 'https://example.com/b')).toBe(false);
    expect(samePageUrl('https://example.com/a/', 'https://example.com/a')).toBe(true);
  });
});
