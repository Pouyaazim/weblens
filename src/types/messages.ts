import type { PageData } from './page';

export type ExtractResponse =
  | { ok: true; data: PageData }
  | { ok: false; error: string };

export type ActiveTabResponse =
  | { ok: true; url: string | null }
  | { ok: false; error: string };
