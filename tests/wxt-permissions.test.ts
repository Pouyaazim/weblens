import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('wxt permission manifest', () => {
  const source = readFileSync(resolve(__dirname, '../wxt.config.ts'), 'utf8');

  it('does not request access to every website', () => {
    expect(source).not.toMatch(/optional_host_permissions/);
    expect(source).not.toMatch(/['"]https:\/\/\*\/\*['"]/);
    expect(source).not.toMatch(/['"]http:\/\/\*\/\*['"]/);
  });

  it('does not require the tabs permission', () => {
    expect(source).not.toMatch(/['"]tabs['"]/);
  });

  it('does not declare remote service host permissions', () => {
    const hostBlock = source.match(/host_permissions:\s*\[([\s\S]*?)\]/)?.[1] ?? source;
    expect(hostBlock).not.toMatch(/openrouter\.ai|googleapis\.com|openai\.com|bing\.com|githubusercontent/i);
  });
});
