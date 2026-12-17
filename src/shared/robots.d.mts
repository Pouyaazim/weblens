export function inspectRobots(text: string, url: string, product?: string): {
  allowed: boolean;
  rule: { allow: boolean; pattern: string; line: number } | null;
  sitemaps: string[];
  path: string;
  origin: string;
} | null;
