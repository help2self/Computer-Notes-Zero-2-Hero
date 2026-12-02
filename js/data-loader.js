const cache = new Map();
let indexCache = null;

export async function loadIndex() {
  if (indexCache) return indexCache;
  const res = await fetch("data/index.json");
  if (!res.ok) throw new Error("Failed to load index.json");
  indexCache = await res.json();
  return indexCache;
}

export async function loadChapter(chId) {
  if (cache.has(chId)) return cache.get(chId);
  const res = await fetch(`data/${chId}.json`);
  if (!res.ok) throw new Error(`Failed to load ${chId}.json`);
  const data = await res.json();
  cache.set(chId, data);
  return data;
}

export async function preloadAllChapters(indexList) {
  await Promise.all(indexList.map(c => loadChapter(c.id).catch(() => null)));
}
