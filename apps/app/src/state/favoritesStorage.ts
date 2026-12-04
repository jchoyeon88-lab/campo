import type { Destination } from './model.ts';

export interface FavoritesStorage {
  read(): Promise<Destination[]>;
  write(items: readonly Destination[]): Promise<void>;
}

function isDestination(value: unknown): value is Destination {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.key === 'string' && item.key.length > 0
    && typeof item.name === 'string' && typeof item.searchTerm === 'string'
    && (item.nodeId === null || typeof item.nodeId === 'string') && typeof item.demo === 'boolean'
    && typeof item.kind === 'string' && ['place', 'essay', 'stall', 'event', 'stage'].includes(item.kind)
    && (item.campus === undefined || item.campus === 'base' || item.campus === 'festival')
    && (item.fromNodeId == null || typeof item.fromNodeId === 'string')
    && (item.flow === undefined || item.flow === 'enter' || item.flow === 'queue' || item.flow === 'exit')
    && (item.locationLabel === undefined || typeof item.locationLabel === 'string');
}

interface Snapshot { revision: number; items: Destination[] }
function parseSnapshot(text: string | null): Snapshot | null {
  if (!text) return null;
  try {
    const snapshot = JSON.parse(text) as Snapshot;
    if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1 || !Array.isArray(snapshot.items)) return null;
    const items = new Map<string, Destination>();
    for (const item of snapshot.items) if (isDestination(item)) items.set(item.key, item);
    return { revision: snapshot.revision, items: [...items.values()] };
  } catch { return null; }
}

/** Alternate files so an interrupted write leaves the last complete snapshot readable. */
export function favoritesStorage(readFile: (slot: number) => Promise<string | null>, writeFile: (slot: number, text: string) => Promise<void>): FavoritesStorage {
  let revision = 0;
  return {
    async read() {
      const snapshots = await Promise.all([readFile(0), readFile(1)]);
      const saved = snapshots.map(parseSnapshot).sort((a, b) => (b?.revision ?? 0) - (a?.revision ?? 0))[0];
      revision = saved?.revision ?? 0;
      return saved?.items ?? [];
    },
    async write(items) {
      const next = revision + 1;
      await writeFile(next % 2, JSON.stringify({ revision: next, items }));
      revision = next;
    },
  };
}
