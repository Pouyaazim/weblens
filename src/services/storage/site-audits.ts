import { openDB } from 'idb';
import type { SiteAudit } from '@/engines/v2/site-audit';

export interface StoredSiteAudit {
  id: string;
  audit: SiteAudit;
}

function database() {
  return openDB<{ audits: { key: string; value: StoredSiteAudit; indexes: { bySeed: string } } }>('weblens-site-audits', 1, {
    upgrade(db) { db.createObjectStore('audits', { keyPath: 'id' }).createIndex('bySeed', 'audit.seed'); },
  });
}

export async function saveSiteAudit(audit: SiteAudit) {
  const db = await database();
  try {
    const entry = { id: crypto.randomUUID(), audit };
    await db.add('audits', entry);
    return entry;
  } finally { db.close(); }
}

export async function listSiteAudits(seed?: string) {
  const db = await database();
  try {
    const items = seed ? await db.getAllFromIndex('audits', 'bySeed', seed) : await db.getAll('audits');
    return items.sort((a, b) => b.audit.analyzedAt.localeCompare(a.audit.analyzedAt));
  } finally { db.close(); }
}
