import { describe, expect, it } from 'vitest';
import { toUserError } from '@/utils/user-errors';

describe('toUserError', () => {
  it('turns a raw access failure into a plain message', () => {
    const message = toUserError('Cannot access contents of the page. Extension manifest must request permission.');
    expect(message).not.toMatch(/manifest/i);
    expect(message).toMatch(/آیکون|تحلیل|صفحه/);
  });

  it('explains unsupported pages with a short next step', () => {
    expect(toUserError('chrome://extensions is not allowed')).toMatch(/http/);
  });

  it('simplifies network failures', () => {
    expect(toUserError('Failed to fetch')).toMatch(/اینترنت|شبکه|بارگذاری|کاوشگر/);
  });

  it('keeps an already readable message unchanged', () => {
    const original = 'آدرس را وارد کنید و دوباره تحلیل را شروع کنید.';
    expect(toUserError(original)).toBe(original);
  });

  it('hides stack-like technical text', () => {
    const message = toUserError('TypeError: Cannot read properties of undefined (reading foo) at background.js:12');
    expect(message).not.toMatch(/TypeError/);
    expect(message).not.toMatch(/background\.js/);
  });
});
