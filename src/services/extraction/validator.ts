/** اعتبارسنجی داده ورودی از Content Script با Zod. */
import { z } from 'zod';

export const PageDataSchema = z.object({
  mainContent: z.object({ text: z.string().max(40000), root: z.string().max(30), truncated: z.boolean() }).optional(),
  technicalSnapshot: z.object({
    microdataTypes: z.array(z.string().max(250)).max(50).optional(),
    rdfaTypes: z.array(z.string().max(250)).max(50).optional(),
    baseUrl: z.string(),
    canonicalHrefs: z.array(z.string()).max(32),
    canonicalTruncated: z.boolean(),
    navigation: z.object({
      status: z.number().int().min(100).max(599).nullable(),
      redirects: z.number().int().nonnegative(),
      ttfbMs: z.number().nonnegative().nullable(),
    }).nullable(),
  }).optional(),
  url: z.string().min(1),
  protocol: z.enum(['http:', 'https:', 'other']),
  title: z.string(),
  lang: z.string(),
  metaDescription: z.string(),
  canonical: z.string().nullable(),
  robotsMeta: z.string(),
  viewport: z.string().nullable(),
  headings: z.array(z.object({ level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]), text: z.string() })),
  images: z.array(z.object({ src: z.string(), alt: z.string().nullable(), width: z.number().nullable(), height: z.number().nullable() })),
  links: z.array(z.object({ href: z.string(), text: z.string(), isInternal: z.boolean(), rel: z.string(), target: z.string().nullable() })),
  metas: z.array(z.object({ name: z.string(), property: z.string(), content: z.string() })),
  openGraph: z.record(z.string(), z.string()),
  twitterCard: z.record(z.string(), z.string()),
  jsonLd: z.array(z.object({ raw: z.string(), parsed: z.unknown(), parseError: z.string().nullable(),
    types: z.array(z.string()), skipped: z.boolean().optional() })),
  paragraphs: z.array(z.object({ text: z.string(), wordCount: z.number() })),
  visibleText: z.string(),
  wordCount: z.number().nonnegative(),
  author: z.string().nullable(),
  publishedTime: z.string().nullable(),
  modifiedTime: z.string().nullable(),
  extractedAt: z.string(),
  truncated: z.boolean(),
});

export type ValidatedPageData = z.infer<typeof PageDataSchema>;
