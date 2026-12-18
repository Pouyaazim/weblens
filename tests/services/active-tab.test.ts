import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyTabUrl,
  isTrustedPanelSender,
} from '@/services/extension/active-tab';

describe('active tab access', () => {
  it('treats a hidden tab URL as missing access, not as an unsupported page', () => {
    expect(classifyTabUrl(undefined)).toEqual({ kind: 'no-access' });
    expect(classifyTabUrl('')).toEqual({ kind: 'no-access' });
  });

  it('accepts http and https pages', () => {
    expect(classifyTabUrl('https://example.com/path')).toEqual({ kind: 'ok', url: 'https://example.com/path' });
    expect(classifyTabUrl('http://127.0.0.1:8765/')).toEqual({ kind: 'ok', url: 'http://127.0.0.1:8765/' });
  });

  it('rejects browser and extension pages', () => {
    expect(classifyTabUrl('chrome://extensions')).toEqual({ kind: 'unsupported' });
    expect(classifyTabUrl('chrome-extension://abc/sidepanel.html')).toEqual({ kind: 'unsupported' });
    expect(classifyTabUrl('about:debugging')).toEqual({ kind: 'unsupported' });
  });

  it('trusts messages from the extension panel only', () => {
    const panel = 'chrome-extension://abc/sidepanel.html';
    expect(isTrustedPanelSender({ id: 'abc', url: panel }, 'abc', panel)).toBe(true);
    expect(isTrustedPanelSender({ id: 'abc', url: `${panel}?x=1` }, 'abc', panel)).toBe(true);
    expect(isTrustedPanelSender({ id: 'other', url: panel }, 'abc', panel)).toBe(false);
    expect(isTrustedPanelSender({ id: 'abc', url: 'https://example.com/' }, 'abc', panel)).toBe(false);
  });
});

describe('panel open behavior', () => {
  const source = readFileSync(resolve(__dirname, '../../entrypoints/background.ts'), 'utf8');

  it('opens the panel from the toolbar click so activeTab is granted', () => {
    expect(source).toMatch(/action\.onClicked/);
    expect(source).toMatch(/sidePanel\.open/);
    expect(source).not.toMatch(/openPanelOnActionClick:\s*true/);
  });
});
