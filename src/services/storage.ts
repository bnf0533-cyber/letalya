import type { DraftState, SentMessage, UserSettings } from '../types';

const KEYS = {
  SETTINGS: 'letalya_settings_v1',
  HISTORY: 'letalya_history_v1',
  DRAFT: 'letalya_draft_v1',
  CACHE: 'letalya_gen_cache_v1',
  DETECTED_MODEL: 'letalya_detected_model_v2',
  LIKED_EXAMPLES: 'letalya_liked_examples_v1',
  RECENT_NOTES: 'letalya_recent_notes_v1',
} as const;

export const DEFAULT_SETTINGS: UserSettings = {
  geminiApiKey: '',
  openRouterApiKey: '',
  groqApiKey: '',
  geminiModel: 'auto',
  talyaPhone: '',
  personalContext: '',
  writingStyle: '',
};

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): void {
  const prev = loadSettings();
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  // If API key or model choice changed, clear cached auto-detected model
  if (
    prev.geminiApiKey !== settings.geminiApiKey ||
    prev.geminiModel !== settings.geminiModel
  ) {
    localStorage.removeItem(KEYS.DETECTED_MODEL);
  }
}

export function loadDetectedModel(apiKey: string): string | null {
  try {
    const raw = localStorage.getItem(KEYS.DETECTED_MODEL);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { keySuffix: string; model: string; ts: number };
    const suffix = apiKey.slice(-8);
    // Re-check once every 24h in case user upgraded their API tier
    if (parsed.keySuffix !== suffix || Date.now() - parsed.ts > 86400000) {
      return null;
    }
    return parsed.model;
  } catch {
    return null;
  }
}

export function saveDetectedModel(apiKey: string, model: string): void {
  localStorage.setItem(
    KEYS.DETECTED_MODEL,
    JSON.stringify({
      keySuffix: apiKey.slice(-8),
      model,
      ts: Date.now(),
    })
  );
}

export function loadHistory(): SentMessage[] {
  try {
    const raw = localStorage.getItem(KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(history: SentMessage[]): void {
  localStorage.setItem(KEYS.HISTORY, JSON.stringify(history));
}

export function addSentMessage(message: SentMessage): SentMessage[] {
  const current = loadHistory();
  const updated = [message, ...current];
  saveHistory(updated);
  return updated;
}

/**
 * If an identical 'generated' entry already exists in recent history, upgrades it
 * to 'sent' (updating timestamp) instead of creating a duplicate card.
 */
export function markOrAddSentMessage(message: SentMessage): SentMessage[] {
  const current = loadHistory();
  const normalized = message.text.trim();
  const existingIdx = current.findIndex(
    (item) => item.status === 'generated' && item.text.trim() === normalized
  );

  if (existingIdx !== -1) {
    const upgraded: SentMessage = {
      ...current[existingIdx],
      ...message,
      id: current[existingIdx].id,
      status: 'sent',
      timestamp: Date.now(),
    };
    const next = [upgraded, ...current.filter((_, idx) => idx !== existingIdx)];
    saveHistory(next);
    return next;
  }

  const next = [{ ...message, status: 'sent' as const }, ...current];
  saveHistory(next);
  return next;
}

export function deleteSentMessage(id: string): SentMessage[] {
  const updated = loadHistory().filter((item) => item.id !== id);
  saveHistory(updated);
  return updated;
}

export function clearHistory(): void {
  localStorage.removeItem(KEYS.HISTORY);
}

export function loadDraft(): DraftState | null {
  try {
    const raw = localStorage.getItem(KEYS.DRAFT);
    if (!raw) return null;
    return JSON.parse(raw) as DraftState;
  } catch {
    return null;
  }
}

export function saveDraft(draft: DraftState): void {
  localStorage.setItem(KEYS.DRAFT, JSON.stringify(draft));
}

interface CacheEntry {
  text: string;
  modelUsed?: string;
  timestamp: number;
}

const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

function loadCacheMap(): Record<string, CacheEntry> {
  try {
    const raw = localStorage.getItem(KEYS.CACHE);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

export function getCachedGeneration(key: string): { text: string; modelUsed?: string } | null {
  const map = loadCacheMap();
  const entry = map[key];
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    return null;
  }
  return { text: entry.text, modelUsed: entry.modelUsed };
}

export function setCachedGeneration(key: string, text: string, modelUsed?: string): void {
  const map = loadCacheMap();
  const now = Date.now();
  const prunedEntries = Object.entries(map)
    .filter(([, val]) => now - val.timestamp <= CACHE_TTL_MS)
    .slice(-19);

  const nextMap: Record<string, CacheEntry> = Object.fromEntries(prunedEntries);
  nextMap[key] = { text, modelUsed, timestamp: now };
  localStorage.setItem(KEYS.CACHE, JSON.stringify(nextMap));
}

export function clearGenerationCache(): void {
  localStorage.removeItem(KEYS.CACHE);
  localStorage.removeItem(KEYS.DETECTED_MODEL);
}

export function loadLikedExamples(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.LIKED_EXAMPLES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleLikedExample(text: string): { list: string[]; liked: boolean } {
  const clean = text.trim();
  if (!clean) return { list: loadLikedExamples(), liked: false };
  const current = loadLikedExamples();
  const exists = current.includes(clean);
  const next = exists
    ? current.filter((item) => item !== clean)
    : [clean, ...current].slice(0, 20);
  localStorage.setItem(KEYS.LIKED_EXAMPLES, JSON.stringify(next));
  return { list: next, liked: !exists };
}

export function loadRecentNotes(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.RECENT_NOTES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      }
    }
  } catch {
    // fall through to backfill
  }

  // One-time backfill from existing AI/edited message history so past situations appear immediately
  const seen = new Set<string>();
  const backfilled: string[] = [];
  for (const item of loadHistory()) {
    if (item.source === 'fallback') continue;
    const note = item.personalNote?.trim();
    if (!note || seen.has(note)) continue;
    seen.add(note);
    backfilled.push(note);
    if (backfilled.length >= 25) break;
  }

  if (backfilled.length > 0) {
    localStorage.setItem(KEYS.RECENT_NOTES, JSON.stringify(backfilled));
  }
  return backfilled;
}

export function addRecentNote(note: string): string[] {
  const clean = note.trim();
  const current = loadRecentNotes();
  if (!clean) return current;
  const next = [clean, ...current.filter((item) => item.trim() !== clean)].slice(0, 25);
  localStorage.setItem(KEYS.RECENT_NOTES, JSON.stringify(next));
  return next;
}

export function deleteRecentNote(note: string): string[] {
  const clean = note.trim();
  const next = loadRecentNotes().filter((item) => item.trim() !== clean);
  localStorage.setItem(KEYS.RECENT_NOTES, JSON.stringify(next));
  return next;
}


