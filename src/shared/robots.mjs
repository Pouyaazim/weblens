function normalizePath(value) {
  return Array.from(value).map((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) return '%EF%BF%BD';
    return codePoint > 127 ? encodeURIComponent(character) : character;
  })
    .join('').replace(/%([a-f\d]{2})/gi, (_, hex) => {
      const character = String.fromCharCode(parseInt(hex, 16));
      return /^[a-z\d._~-]$/i.test(character) ? character : '%' + hex.toUpperCase();
    });
}

function matches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const tokens = (anchored ? pattern.slice(0, -1) : pattern).split('');
  let states = new Uint8Array(path.length + 1);
  states[0] = 1;
  for (const token of tokens) {
    const next = new Uint8Array(states.length);
    if (token === '*') {
      next[0] = states[0] ?? 0;
      for (let index = 1; index < next.length; index++) next[index] = (next[index - 1] ?? 0) | (states[index] ?? 0);
    } else {
      for (let index = 0; index < path.length; index++) if (path[index] === token) next[index + 1] = states[index] ?? 0;
    }
    states = next;
  }
  return anchored ? states[path.length] === 1 : states.includes(1);
}

export function inspectRobots(text, url, product = 'googlebot') {
  if (new TextEncoder().encode(text).length > 512_000) return null;
  const target = new URL(url);
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return null;
  const path = normalizePath(target.pathname + target.search);
  const groups = [];
  let group;
  const sitemaps = [];
  for (const [index, line] of text.split(/\r\n|[\r\n]/).entries()) {
    const match = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(line.split('#', 1)[0] ?? '');
    const key = match?.[1]?.toLowerCase();
    const value = match?.[2] ?? '';
    if (key === 'user-agent' && value) {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && (key === 'allow' || key === 'disallow')) {
      group.rules.push({ allow: key === 'allow', pattern: normalizePath(value), line: index + 1 });
    } else if (key === 'sitemap' && /^https?:\/\//i.test(value) && sitemaps.length < 20) {
      sitemaps.push(value);
    }
  }
  const specific = groups.filter(({ agents }) => agents.includes(product.toLowerCase()));
  const rules = (specific.length ? specific : groups.filter(({ agents }) => agents.includes('*')))
    .flatMap(({ rules }) => rules).filter(({ pattern }) => pattern.startsWith('/'));
  if (rules.reduce((work, { pattern }) => work + pattern.length * (path.length + 1), 0) > 2_000_000) return null;
  let best;
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) best = rule;
  }
  return { allowed: best?.allow ?? true, rule: best ?? null, sitemaps, path, origin: target.origin };
}
