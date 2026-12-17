import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('wxt permission manifest', () => {
  const source = readFileSync(resolve(__dirname, '../wxt.config.ts'), 'utf8');

  it('does not require access to every website at install', () => {
    expect(source).not.toMatch(/host_permissions:\s*\[[^\]]*['"]https:\/\/\*\/\*['"]/);
    expect(source).toMatch(/optional_host_permissions/);
  });

  it('does not require the tabs permission', () => {
    expect(source).not.toMatch(/permissions:\s*\[[^\]]*['"]tabs['"]/);
  });
});
