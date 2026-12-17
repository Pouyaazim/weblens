import type { PageData } from './page';

export type ExtractResponse =
  | { ok: true; data: PageData }
  | { ok: false; error: string };
