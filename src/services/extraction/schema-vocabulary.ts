import type { PageData } from '@/types/page';
import { readBoundedJson } from '@/services/http/bounded-json';

export const vocabularyVersion = '30.1';
export const vocabularyUrl = 'https://raw.githubusercontent.com/schemaorg/schemaorg/main/data/releases/30.1/schemaorg-current-https.jsonld';
type Vocabulary = { types: Set<string>; properties: Set<string>; ranges: Map<string, string[]>; parents: Map<string, string[]> };
type Dict = Record<string, unknown>;

export interface VocabularyReport {
  version: string;
  checkedAt: string;
  checkedTerms: number;
  skippedBranches: number;
  findings: Array<{ block: number; path: string; term: string; kind: 'class' | 'property' | 'syntax' | 'structure' | 'range';
    explanation?: string; evidence?: string }>;
}

function dictionary(value: unknown): Dict | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Dict : null;
}

function termName(value: string, allowBare: boolean) {
  const explicit = /^(?:https?:\/\/schema\.org\/|schema:)([a-z][a-z\d]*)$/i.exec(value)?.[1];
  return explicit ?? (allowBare && /^[a-z][a-z\d]*$/i.test(value) ? value : null);
}

export function readVocabulary(raw: unknown): Vocabulary {
  const graph = dictionary(raw)?.['@graph'];
  if (!Array.isArray(graph)) throw new Error('Schema.org vocabulary graph is missing.');
  const types = new Set<string>();
  const properties = new Set<string>();
  const ranges = new Map<string, string[]>();
  const parents = new Map<string, string[]>();
  function references(values: unknown) {
    return [values].flat().flatMap((value) => {
      const id = dictionary(value)?.['@id'];
      const name = typeof id === 'string' ? termName(id, false) : null;
      return name ? [name] : [];
    });
  }
  for (const entry of graph) {
    const node = dictionary(entry);
    if (!node || typeof node['@id'] !== 'string') continue;
    const term = termName(node['@id'], false);
    if (!term) continue;
    const kinds = [node['@type']].flat();
    if (kinds.some((kind) => typeof kind === 'string' && /(?:^rdfs:|[#/])Class$/.test(kind))) {
      types.add(term);
      parents.set(term, references(node['rdfs:subClassOf']));
    }
    if (kinds.some((kind) => typeof kind === 'string' && /(?:^rdf:|[#/])Property$/.test(kind))) {
      properties.add(term);
      const knownRanges = references(node['schema:rangeIncludes'] ?? node['https://schema.org/rangeIncludes']);
      if (knownRanges.length) ranges.set(term, knownRanges);
    }
  }
  if (!types.has('Thing') || !properties.has('name')) throw new Error('Schema.org vocabulary is incomplete.');
  return { types, properties, ranges, parents };
}

export function checkVocabulary(blocks: readonly PageData['jsonLd'][number][], vocabulary: Vocabulary): VocabularyReport {
  let checkedTerms = 0;
  let skippedBranches = 0;
  const findings: VocabularyReport['findings'] = [];
  const limit = 10000;
  let visited = 0;
  const primitiveRanges = new Set(['Text', 'URL', 'Boolean', 'Date', 'DateTime', 'Time', 'Number', 'Float', 'Integer', 'DataType']);
  function derivesFrom(type: string, allowed: string[]) {
    const queue = [type];
    const seen = new Set<string>();
    for (const name of queue) {
      if (allowed.includes(name)) return true;
      if (seen.has(name)) continue;
      seen.add(name);
      queue.push(...(vocabulary.parents.get(name) ?? []));
    }
    return false;
  }

  function issue(block: number, path: string, term: string, kind: VocabularyReport['findings'][number]['kind'],
    explanation: string, value: unknown) {
    if (findings.length >= 100) { skippedBranches++; return; }
    const evidence = typeof value === 'string' ? value.slice(0, 280)
      : Array.isArray(value) ? `array(${value.length})` : value === null ? 'null' : typeof value;
    findings.push({ block, path, term, kind, explanation, evidence });
  }

  function valueMatches(value: unknown, type: string): boolean {
    switch (type) {
      case 'Boolean': return typeof value === 'boolean' || (typeof value === 'string' && /^(https?:\/\/schema\.org\/)?(True|False)$/.test(value));
      case 'Integer': return typeof value === 'number' ? Number.isInteger(value)
        : typeof value === 'string' && /^[+-]?\d+$/.test(value);
      case 'Number':
      case 'Float': return typeof value === 'number' ? Number.isFinite(value)
        : typeof value === 'string' && !!value.trim() && Number.isFinite(Number(value));
      case 'Date': return typeof value === 'string' && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value);
      case 'DateTime': return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
      default: return true;
    }
  }

  function check(value: string, kind: 'class' | 'property', block: number, path: string, inheritedSchema: boolean) {
    const term = termName(value, inheritedSchema);
    if (!term) {
      skippedBranches++;
      return;
    }
    checkedTerms++;
    if (!(kind === 'class' ? vocabulary.types : vocabulary.properties).has(term)) {
      issue(block, path, term, kind, 'در نسخهٔ واژگان بررسی‌شده پیدا نشد.', value);
    }
  }

  function visit(value: unknown, inherited: boolean, block: number, path: string, depth: number) {
    if (++visited > limit || depth > 25) {
      skippedBranches++;
      return;
    }
    if (Array.isArray(value)) {
      for (const [index, child] of value.entries()) {
        if (visited >= limit) { skippedBranches++; break; }
        visit(child, inherited, block, `${path}[${index}]`, depth + 1);
      }
      return;
    }
    const node = dictionary(value);
    if (!node) return;
    let schemaContext = inherited;
    if (Object.hasOwn(node, '@context')) {
      const context = node['@context'];
      if (typeof context !== 'string' || !/^https?:\/\/schema\.org\/?$/i.test(context)) {
        skippedBranches++;
        return;
      }
      schemaContext = true;
    }
    if (Object.hasOwn(node, '@id') && typeof node['@id'] !== 'string') {
      issue(block, `${path}.@id`, '@id', 'structure', 'شناسهٔ گره باید رشته باشد.', node['@id']);
    }
    if (Object.hasOwn(node, '@graph') && !dictionary(node['@graph']) && !Array.isArray(node['@graph'])) {
      issue(block, `${path}.@graph`, '@graph', 'structure', 'گراف باید گره یا آرایهٔ گره‌ها باشد.', node['@graph']);
    }
    const graph = node['@graph'];
    if (Array.isArray(graph) && graph.some((entry) => !dictionary(entry))) {
      issue(block, `${path}.@graph`, '@graph', 'structure', 'آرایه گراف دارای عضو غیرگره است.', graph);
    }
    if (Object.hasOwn(node, '@type')) {
      for (const type of [node['@type']].flat()) {
        if (typeof type === 'string') check(type, 'class', block, `${path}.@type`, schemaContext);
        else issue(block, `${path}.@type`, '@type', 'structure', 'نوع باید رشته یا آرایهٔ رشته‌ها باشد.', type);
      }
    }
    for (const [property, child] of Object.entries(node)) {
      if (visited >= limit) { skippedBranches++; break; }
      if (!property.startsWith('@')) {
        check(property, 'property', block, `${path}.${property}`, schemaContext);
        const term = termName(property, schemaContext);
        const allowed = term ? vocabulary.ranges.get(term) : undefined;
        if (term && allowed?.length) {
          for (const [index, candidate] of [child].flat().slice(0, 100).entries()) {
            const fieldPath = `${path}.${property}${Array.isArray(child) ? `[${index}]` : ''}`;
            const object = dictionary(candidate);
            if (object && !Object.hasOwn(object, '@context') && allowed.every((type) => vocabulary.types.has(type) && !primitiveRanges.has(type))) {
              const declared = [object['@type']].flat().flatMap((type) => {
                const name = typeof type === 'string' ? termName(type, schemaContext) : null;
                return name ? [name] : [];
              });
              if (declared.length && declared.every((type) => vocabulary.types.has(type))
                && !declared.some((type) => derivesFrom(type, allowed))) {
                issue(block, fieldPath, term, 'range', `نوع گره با رابطهٔ پیشنهادی واژگان هم‌خوانی ندارد: ${allowed.join(', ')}.`,
                  declared.join(', '));
              }
            }
            const literal = object?.['@value'] ?? candidate;
            if (literal == null || (typeof literal === 'object') || allowed.some((type) => valueMatches(literal, type))) continue;
            issue(block, fieldPath, term, 'range',
              `مقدار با محدودهٔ پیشنهادی واژگان سازگار به‌نظر نمی‌رسد: ${allowed.join(', ')}.`, literal);
          }
        }
      }
      if (property !== '@context' && property !== '@type') visit(child, schemaContext, block, `${path}.${property}`, depth + 1);
    }
  }
  for (const [index, block] of blocks.entries()) {
    if (block.skipped) { skippedBranches++; continue; }
    if (block.parseError) {
      issue(index + 1, '$', 'JSON-LD', 'syntax', 'JSON این بلوک قابل تجزیه نیست.', block.parseError);
      continue;
    }
    if (!dictionary(block.parsed) && !Array.isArray(block.parsed)) {
      issue(index + 1, '$', 'JSON-LD', 'structure', 'ریشهٔ بلوک باید شیء یا آرایه باشد.', block.parsed);
      continue;
    }
    visit(block.parsed, false, index + 1, '$', 0);
  }
  return { version: vocabularyVersion, checkedAt: new Date().toISOString(), checkedTerms, skippedBranches, findings };
}

let cached: Promise<Vocabulary> | undefined;
export async function validatePageVocabulary(page: PageData) {
  cached ??= (async () => {
    const response = await fetch(vocabularyUrl, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Vocabulary HTTP ${response.status}`);
    }
    return readVocabulary(await readBoundedJson(response, 8_000_000));
  })().catch((error) => { cached = undefined; throw error; });
  return checkVocabulary(page.jsonLd, await cached);
}
