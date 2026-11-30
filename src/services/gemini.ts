import curatedData from '../data/curatedLines.json';
import fallbackBank from '../data/fallbackMessages.json';
import {
  formatModelDisplayName,
  type FallbackItem,
  type FallbackReason,
  type GeminiModelChoice,
  type MessageMode,
  type MessageSource,
  type SentMessage,
  type UserSettings,
  type VibeType,
} from '../types';
import {
  getCachedGeneration,
  loadDetectedModel,
  loadLikedExamples,
  saveDetectedModel,
  setCachedGeneration,
} from './storage';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1';
const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

const STATIC_GEMINI_STRONG = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-3.1-pro-preview',
  'gemini-3-pro-preview',
  'gemini-2.5-pro',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
];

const STATIC_OPENROUTER_FREE = [
  'deepseek/deepseek-chat-v3-0324:free',
  'deepseek/deepseek-r1:free',
  'qwen/qwen3-235b-a22b:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'openrouter/free',
];

const STATIC_GROQ_MODELS = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'moonshotai/kimi-k2-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
];

// Fast-path speed caches (in-memory per session)
const GEMINI_TIMEOUT_MS = 22000;
const FAST_PROVIDER_TIMEOUT_MS = 15000;
const modelCooldownUntil = new Map<string, number>();
let cachedOpenRouterModels: string[] | null = null;
let cachedGroqModels: string[] | null = null;
let cachedGeminiDiscovered: { keySuffix: string; models: string[] } | null = null;

function isOnCooldown(id: string): boolean {
  const until = modelCooldownUntil.get(id);
  if (!until) return false;
  if (Date.now() > until) {
    modelCooldownUntil.delete(id);
    return false;
  }
  return true;
}

function setCooldown(id: string, ms: number): void {
  modelCooldownUntil.set(id, Date.now() + ms);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FAST_PROVIDER_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

const VIBE_PROMPT_MAP: Record<VibeType, string> = {
  romantic: 'רומנטי, אינטימי, אמיתי ומחובר. אהבה שקטה וכנה בלי דרמה מוגזמת',
  playful: 'קליל, שנון, מצחיק בקטנה ומפלרטט בטבעיות כמו בזוגיות אמיתית',
  appreciation: 'הערכה אמיתית וכנה על מי שהיא ועל הדברים הקטנים והגדולים ביום-יום',
  missing: 'געגוע פשוט ואמיתי. הרצון להיות איתה כבר ולהיפגש',
  edgy: 'שילוב חד של אהבה עמוקה ומשיכה אמיתית לאשתו, עם פלרטוט גברי בטוח בעצמו ופאנץ׳ עוקצני-עצמי מצחיק בסוף (כמו "את הבוסית", "אין לי סיכוי לנצח בוויכוח", "מוציאה אותי מריכוז בשתי שניות", "מפילה אותי בחיוך אחד ואז משחקת אותה תמימה"). חם, אמיתי, שנון, מכבד ובלי קיטש',
};

export interface GenerationResult {
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
  errorDetail?: string;
  fromCache?: boolean;
}

export interface GenerateOptions {
  mode: MessageMode;
  vibe: VibeType;
  personalNote: string;
  settings: UserSettings;
  recentHistory: SentMessage[];
  forceRegenerate?: boolean;
  excludeText?: string;
  onProgress?: (statusText: string, modelLabel?: string) => void;
}

/**
 * Synchronously predicts which provider/model is lined up first for the next generation,
 * so the user knows before even tapping "כתוב".
 */
export function getExpectedNextModelLabel(settings: UserSettings): string {
  const geminiKey = settings.geminiApiKey.trim();
  const openRouterKey = (settings.openRouterApiKey ?? '').trim();
  const groqKey = (settings.groqApiKey ?? '').trim();

  if (geminiKey) {
    if (settings.geminiModel && settings.geminiModel !== 'auto') {
      return formatModelDisplayName(settings.geminiModel);
    }
    const detected = loadDetectedModel(geminiKey);
    return detected ? formatModelDisplayName(detected) : 'Gemini AI';
  }
  if (openRouterKey) return 'OpenRouter (DeepSeek/Qwen)';
  if (groqKey) return 'Groq • Llama 3.3 70B';
  return 'מאגר מקומי';
}

export interface ApiTestResult {
  ok: boolean;
  bestModel?: string;
  availableModels: string[];
  error?: string;
}

function sanitizeOutput(raw: string): string {
  return raw
    // Strip <think>...</think> blocks (closed or unclosed) emitted by reasoning models
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim()
    .replace(/^["״']+|["״']+$/g, '')
    .replace(/\s*—\s*/g, ', ')
    .trim();
}

/**
 * Lightweight quality gate: rejects garbled outputs (CJK/Arabic/Cyrillic leaks,
 * English-only replies, or truncated text) so we automatically try the next model.
 */
function isValidHebrewOutput(text: string, mode: MessageMode): boolean {
  if (!text) return false;
  const minLen = mode === 'letter' ? 60 : 12;
  if (text.length < minLen) return false;
  // Reject stray CJK / Cyrillic / Arabic script leaks common in some open-weight models
  if (/[\u4E00-\u9FFF\u3040-\u30FF\u0400-\u04FF\u0600-\u06FF]/.test(text)) return false;
  // Ensure text is predominantly Hebrew
  const hebrewChars = (text.match(/[\u0590-\u05FF]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  if (hebrewChars < 10 || latinChars > hebrewChars * 0.4) return false;
  return true;
}

function getIsraelTimeContext(): { label: string; bucket: string } {
  const now = new Date();
  const ilFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = ilFormatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const timeStr = `${String(hour).padStart(2, '0')}:${minute}`;

  const dayMap: Record<string, string> = {
    Sun: 'יום ראשון',
    Mon: 'יום שני',
    Tue: 'יום שלישי',
    Wed: 'יום רביעי',
    Thu: 'יום חמישי',
    Fri: 'יום שישי',
    Sat: 'שבת',
  };
  const hebrewDay = dayMap[weekday] ?? '';

  if (weekday === 'Sat' && hour >= 17) {
    return {
      label: `מוצאי שבת, שעה ${timeStr} (תחילת שבוע חדש אחרי שבת)`,
      bucket: 'motzash',
    };
  }
  if (weekday === 'Fri' && hour >= 12) {
    return {
      label: `יום שישי אחר הצהריים / ערב שבת, שעה ${timeStr}`,
      bucket: 'erev-shabbat',
    };
  }

  let period = 'יום';
  let bucket = 'day';
  if (hour >= 5 && hour < 12) {
    period = 'בוקר';
    bucket = 'morning';
  } else if (hour >= 12 && hour < 16) {
    period = 'צהריים';
    bucket = 'noon';
  } else if (hour >= 16 && hour < 19) {
    period = 'אחר הצהריים';
    bucket = 'afternoon';
  } else if (hour >= 19 && hour < 23) {
    period = 'ערב';
    bucket = 'evening';
  } else {
    period = 'לילה מאוחר';
    bucket = 'night';
  }

  return {
    label: `${hebrewDay}, ${period} (שעה ${timeStr} שעון ישראל)`,
    bucket: `${weekday}-${bucket}`,
  };
}

function buildCacheKey(
  model: GeminiModelChoice,
  mode: MessageMode,
  vibe: VibeType,
  note: string,
  context: string,
  writingStyle: string,
  timeBucket: string
): string {
  return [
    model,
    mode,
    vibe,
    timeBucket,
    note.trim().toLowerCase(),
    context.trim().slice(0, 60).toLowerCase(),
    writingStyle.trim().slice(0, 60).toLowerCase(),
  ].join('|');
}

export function lookupCachedMessage(
  mode: MessageMode,
  vibe: VibeType,
  personalNote: string,
  settings: UserSettings
): { text: string; modelUsed?: string } | null {
  const timeContext = getIsraelTimeContext();
  const key = buildCacheKey(
    settings.geminiModel ?? 'auto',
    mode,
    vibe,
    personalNote,
    settings.personalContext,
    settings.writingStyle ?? '',
    timeContext.bucket
  );
  return getCachedGeneration(key);
}

export function pickFallbackMessage(
  mode: MessageMode,
  vibe: VibeType,
  recentHistory: SentMessage[],
  excludeText?: string
): string {
  const items = (fallbackBank as FallbackItem[]).filter(
    (item) => item.mode === mode && item.vibe === vibe
  );

  const recentSet = new Set(recentHistory.slice(0, 20).map((m) => m.text.trim()));
  const normalizedExclude = excludeText?.trim();

  let candidates = items.filter(
    (item) => !recentSet.has(item.text.trim()) && item.text.trim() !== normalizedExclude
  );

  if (candidates.length === 0) {
    candidates = items.filter((item) => item.text.trim() !== normalizedExclude);
  }

  if (candidates.length === 0) {
    candidates = items;
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return chosen ? chosen.text : 'טליה שלי, סתם רציתי להגיד לך שאני אוהב אותך המון ❤️';
}

// ---------- Gemini Discovery & Calls ----------

function scoreGeminiModel(id: string): number {
  const name = id.toLowerCase();
  if (
    /embed|tts|image|imagen|veo|audio|live|transcribe|robotics|computer|aqa|bison|gecko|learnlm|decision|omni|gemma|vision|nano/i.test(
      name
    )
  ) {
    return -1;
  }
  if (!name.startsWith('gemini-')) return -1;

  if (name.includes('gemini-4-carbon')) return 1000;
  if (name.includes('gemini-4-neon')) return 950;
  if (name.includes('gemini-4-argon')) return 920;
  if (name.includes('gemini-4-hydrogen')) return 900;
  if (name.includes('gemini-3.8-flash')) return 850;
  if (name.includes('gemini-3.6-flash')) return 830;
  if (name.includes('gemini-3.1-pro')) return 820;
  if (name.includes('gemini-3-pro')) return 800;
  if (name.includes('gemini-2.5-pro')) return 780;
  if (name.includes('gemini-3.5-flash') && !name.includes('lite')) return 760;
  if (name.includes('gemini-3-flash') && !name.includes('lite')) return 740;
  if (name.includes('gemini-2.5-flash') && !name.includes('lite')) return 700;
  if (name.includes('gemini-2.0-flash') && !name.includes('lite')) return 550;
  if (name.includes('flash-lite')) return 300;
  if (name.includes('pro')) return 650;
  if (name.includes('flash')) return 500;
  return 100;
}

export async function discoverModelsForKey(apiKey: string): Promise<{
  models: string[];
  error?: string;
}> {
  const keySuffix = apiKey.slice(-8);
  if (cachedGeminiDiscovered && cachedGeminiDiscovered.keySuffix === keySuffix) {
    return { models: cachedGeminiDiscovered.models };
  }

  try {
    const res = await fetchWithTimeout(`${GEMINI_API_BASE}?key=${encodeURIComponent(apiKey)}`, {}, 5000);
    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      return { models: [], error: msg };
    }

    const rawList: Array<{ name?: string; supportedGenerationMethods?: string[] }> =
      Array.isArray(data?.models) ? data.models : [];

    const ranked = rawList
      .filter(
        (m) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => m.name!.replace(/^models\//, ''))
      .map((id) => ({ id, score: scoreGeminiModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    const unique = Array.from(new Set(ranked));
    cachedGeminiDiscovered = { keySuffix, models: unique };
    return { models: unique };
  } catch (err) {
    return {
      models: [],
      error: err instanceof Error ? err.message : 'שגיאת רשת בבדיקת המפתח',
    };
  }
}

async function callSingleGeminiModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<{ text?: string; status: number; errorMessage?: string }> {
  const cleanModel = modelId.replace(/^models\//, '');
  const url = `${GEMINI_API_BASE}/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          maxOutputTokens: mode === 'letter' ? 4096 : 1024,
        },
      }),
    },
    GEMINI_TIMEOUT_MS
  );

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.candidates?.[0]?.content?.parts
    ?.filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
    .map((p: { text?: string }) => p.text ?? '')
    .join('');

  return { text: rawText ? sanitizeOutput(rawText) : undefined, status: response.status };
}

// ---------- OpenRouter (Free Models: DeepSeek, Qwen, Llama, Mistral) ----------

function scoreOpenRouterFreeModel(id: string): number {
  const name = id.toLowerCase();
  if (!name.endsWith(':free') && name !== 'openrouter/free') return -1;
  // Exclude non-text models and small models (<27B) that write broken Hebrew
  if (
    /vision|vl-|embed|image|audio|guard|whisper|coder|phi|tiny|mini|nano|[-:](1|2|3|4|7|8|9|12|14)b\b/i.test(
      name
    )
  ) {
    return -1;
  }

  if (name.includes('gemini-2.5-pro') || name.includes('gemini-2.5-flash')) return 1000;
  if (name.includes('deepseek-v3') || name.includes('deepseek-chat')) return 980;
  if (name.includes('llama-3.3-70b') || name.includes('llama-4-maverick')) return 950;
  if (name.includes('mistral-large') || name.includes('mistral-small')) return 900;
  if (name.includes('gemma-3-27b')) return 860;
  if (name.includes('deepseek-r1') && !name.includes('distill')) return 820;
  if (name.includes('qwen3-235b') || name.includes('qwen-2.5-72b')) return 800;
  if (name === 'openrouter/free') return 700;
  return -1;
}

async function discoverOpenRouterFreeModels(apiKey: string): Promise<string[]> {
  if (cachedOpenRouterModels) return cachedOpenRouterModels;
  try {
    const res = await fetchWithTimeout(
      `${OPENROUTER_API_BASE}/models`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
      5000
    );
    if (!res.ok) return [...STATIC_OPENROUTER_FREE];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreOpenRouterFreeModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    cachedOpenRouterModels = Array.from(
      new Set([...ranked.slice(0, 6), 'openrouter/free', ...STATIC_OPENROUTER_FREE])
    );
    return cachedOpenRouterModels;
  } catch {
    return [...STATIC_OPENROUTER_FREE];
  }
}

async function callOpenRouterModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<{ text?: string; status: number; errorMessage?: string }> {
  const response = await fetchWithTimeout(`${OPENROUTER_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://letalya.app',
      'X-Title': 'Letalya',
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: mode === 'letter' ? 750 : 250,
      temperature: 0.7,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.choices?.[0]?.message?.content;
  const cleaned = rawText ? sanitizeOutput(rawText) : '';
  return {
    text: isValidHebrewOutput(cleaned, mode) ? cleaned : undefined,
    status: response.status,
  };
}

// ---------- Groq (Ultra-Fast Generous Free Tier: Llama 70B, Llama 4 Maverick, Kimi K2) ----------

function scoreGroqModel(id: string): number {
  const name = id.toLowerCase();
  if (
    /whisper|tts|guard|embed|distil|playai|orpheus|compound|qwen|8b|9b/i.test(name)
  ) {
    return -1;
  }

  if (name.includes('llama-3.3-70b')) return 1000;
  if (name.includes('llama-4-maverick')) return 960;
  if (name.includes('kimi-k2')) return 920;
  if (name.includes('llama-4-scout')) return 860;
  if (name.includes('deepseek')) return 840;
  return -1;
}

async function discoverGroqModels(apiKey: string): Promise<string[]> {
  if (cachedGroqModels) return cachedGroqModels;
  try {
    const res = await fetchWithTimeout(
      `${GROQ_API_BASE}/models`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
      5000
    );
    if (!res.ok) return [...STATIC_GROQ_MODELS];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreGroqModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    cachedGroqModels = Array.from(new Set([...ranked.slice(0, 5), ...STATIC_GROQ_MODELS]));
    return cachedGroqModels;
  } catch {
    return [...STATIC_GROQ_MODELS];
  }
}

async function callGroqModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<{ text?: string; status: number; errorMessage?: string }> {
  const response = await fetchWithTimeout(`${GROQ_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: mode === 'letter' ? 750 : 250,
      temperature: 0.65,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.choices?.[0]?.message?.content;
  const cleaned = rawText ? sanitizeOutput(rawText) : '';
  return {
    text: isValidHebrewOutput(cleaned, mode) ? cleaned : undefined,
    status: response.status,
  };
}

// ---------- Connection Testers (for Settings UI) ----------

export async function testApiKeyConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, availableModels: [], error: 'לא הוזן מפתח Gemini' };
  }

  const { models, error } = await discoverModelsForKey(cleanKey);
  if (error || models.length === 0) {
    return {
      ok: false,
      availableModels: [],
      error: error || 'המפתח לא החזיר מודלים זמינים',
    };
  }

  for (const modelId of models.slice(0, 5)) {
    const { text, status, errorMessage } = await callSingleGeminiModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      saveDetectedModel(cleanKey, modelId);
      return { ok: true, bestModel: modelId, availableModels: models.slice(0, 6) };
    }
    if ((status === 401 || status === 400) && errorMessage && /api key/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: 'מפתח Gemini לא תקין' };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 6),
    error: 'המפתח תקין אבל המודלים במכסה מלאה כרגע',
  };
}

export async function testOpenRouterConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, availableModels: [], error: 'לא הוזן מפתח OpenRouter' };
  }

  const models = await discoverOpenRouterFreeModels(cleanKey);
  for (const modelId of models.slice(0, 4)) {
    const { text, status, errorMessage } = await callOpenRouterModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      return {
        ok: true,
        bestModel: `openrouter:${modelId}`,
        availableModels: models.slice(0, 5),
      };
    }
    if (status === 401 || status === 403) {
      return { ok: false, availableModels: [], error: 'מפתח OpenRouter לא תקין' };
    }
    if (errorMessage && /invalid|unauthorized/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: errorMessage };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 5),
    error: 'OpenRouter עמוס זמנית כרגע — נסה שוב בעוד דקה',
  };
}

export async function testGroqConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, availableModels: [], error: 'לא הוזן מפתח Groq' };
  }

  const models = await discoverGroqModels(cleanKey);
  for (const modelId of models.slice(0, 4)) {
    const { text, status, errorMessage } = await callGroqModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      return {
        ok: true,
        bestModel: `groq:${modelId}`,
        availableModels: models.slice(0, 5),
      };
    }
    if (status === 401 || status === 403) {
      return { ok: false, availableModels: [], error: 'מפתח Groq לא תקין' };
    }
    if (errorMessage && /invalid|unauthorized/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: errorMessage };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 5),
    error: 'לא הצלחנו להתחבר ל-Groq כרגע',
  };
}

// ---------- Prompts ----------

function buildSystemInstruction(writingStyle: string, personalContext: string): string {
  const rules = [
    'אתה כותב הודעת וואטסאפ אישית ואמיתית מבעל ישראלי (זכר) לאשתו טליה (נקבה).',
    'כתוב בעברית ישראלית טבעית, תקנית, חמה וישירה בגובה העיניים — כמו שגבר אמיתי כותב מהלב, בלי קלישאות מליציות, בלי מקף ארוך (—) ובלי תרגום מאנגלית.',
    'הקפד על לשון זכר-לנקבה נכונה, התאם בדיוק ליום ולשעה שתקבל בהודעה, ואל תמציא פרטים או מקומות שלא הוזכרו.',
    'גוון בפתיחות ובסיומות. אימוג׳י אחד לכל היותר (או בלי). החזר רק את טקסט ההודעה עצמה ללא כותרות או מירכאות.',
  ];

  if (personalContext.trim()) {
    rules.push(
      '',
      'הקשר ואורח חיים של הזוג (כבד ופעל לפי זה בטבעיות):',
      personalContext.trim().slice(0, 320)
    );
  }

  if (writingStyle.trim()) {
    rules.push(
      '',
      'סגנון הכתיבה האישי של הבעל (חקה את הטון והכינויים):',
      writingStyle.trim().slice(0, 320)
    );
  }

  return rules.join('\n');
}

const VIBE_CURATED_CATEGORIES: Record<VibeType, string[]> = {
  edgy: ['custom-gold', 'bold-edgy', 'all-in-one'],
  playful: ['witty', 'spicy-compliments', 'custom-gold'],
  romantic: ['romantic-twist', 'all-in-one', 'flirty-wink'],
  appreciation: ['daily-short', 'romantic-twist'],
  missing: ['daily-short', 'romantic-twist', 'all-in-one'],
};

function sampleRandom<T>(arr: T[], count: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (copy.length > 0 && out.length < count) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

/**
 * Picks concise Few-Shot style examples matched to BOTH mode length and vibe:
 * - For 'pulse': uses short 1-2 sentence liked examples + curated lines.
 * - For 'letter': uses ONLY full-length liked letters (or 1 vibe-matched letter example)
 *   so short 1-sentence examples never shrink a 120-word love letter down to 20 words!
 */
function pickFewShotExamples(mode: MessageMode, vibe: VibeType): string[] {
  const liked = loadLikedExamples();

  if (mode === 'letter') {
    const longLiked = liked.filter((t) => t.trim().length >= 220);
    if (longLiked.length > 0) {
      return sampleRandom(longLiked, Math.min(2, longLiked.length));
    }
    const letterPool = (fallbackBank as FallbackItem[])
      .filter((item) => item.mode === 'letter' && item.vibe === vibe)
      .map((item) => item.text);
    return sampleRandom(letterPool, 1);
  }

  const shortLiked = liked
    .filter((t) => t.trim().length < 220)
    .map((t) => t.replace(/\s+/g, ' ').slice(0, 180));
  const pickedLiked = sampleRandom(shortLiked, Math.min(2, shortLiked.length));

  const targetCategories = new Set(VIBE_CURATED_CATEGORIES[vibe] || ['custom-gold']);
  const curatedPool = (curatedData.lines as Array<{ categoryId: string; text: string }>)
    .filter((l) => targetCategories.has(l.categoryId))
    .map((l) => l.text);

  const needed = Math.max(0, 3 - pickedLiked.length);
  const pickedCurated = sampleRandom(curatedPool, needed);

  return [...pickedLiked, ...pickedCurated];
}

function buildUserPrompt(
  mode: MessageMode,
  vibe: VibeType,
  personalNote: string,
  recentHistory: SentMessage[],
  timeLabel: string
): string {
  const lengthRule =
    mode === 'letter'
      ? 'מכתב אהבה יומי מלא (חובה: 2 עד 3 פסקאות, בין 110 ל-150 מילים! אל תכתוב הודעה קצרה של משפט אחד).'
      : 'הודעת וואטסאפ קצרה וטבעית (1 עד 2 משפטים בלבד, עד 35 מילים).';

  const parts: string[] = [
    `הזמן והיום עכשיו: ${timeLabel}.`,
    `סוג ההודעה והאורך: ${lengthRule}`,
    `אווירה: ${VIBE_PROMPT_MAP[vibe]}.`,
  ];

  const examples = pickFewShotExamples(mode, vibe);
  if (examples.length > 0) {
    parts.push(
      '',
      'דוגמה לטון ולקצב שהבעל אוהב (קח השראה מהסגנון וכתוב משהו חדש ומקורי, אל תעתיק):',
      ...examples.map((ex, i) => `${i + 1}. "${ex}"`)
    );
  }

  if (personalNote.trim()) {
    parts.push('', `הקשר ספציפי לעכשיו לשלב בטבעיות (בלי להישמע מאולץ): "${personalNote.trim()}".`);
  }

  const recentOpenings = recentHistory
    .filter((m) => m.mode === mode)
    .slice(0, 4)
    .map((m) => m.text.replace(/\s+/g, ' ').slice(0, 45));

  if (recentOpenings.length > 0) {
    parts.push(`אל תחזור על פתיחות או רעיונות מהודעות אחרונות: ${recentOpenings.join(' | ')}.`);
  }

  return parts.join('\n');
}

// ---------- Multi-Provider Smart Waterfall ----------

export async function generateLoveMessage(options: GenerateOptions): Promise<GenerationResult> {
  const {
    mode,
    vibe,
    personalNote,
    settings,
    recentHistory,
    forceRegenerate = false,
    excludeText,
    onProgress,
  } = options;

  const geminiKey = settings.geminiApiKey.trim();
  const openRouterKey = (settings.openRouterApiKey ?? '').trim();
  const groqKey = (settings.groqApiKey ?? '').trim();
  const hasSecondaryProviders = Boolean(openRouterKey || groqKey);
  const modelChoice = settings.geminiModel ?? 'auto';
  const writingStyle = settings.writingStyle ?? '';

  // 1. Offline guard
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
      source: 'fallback',
      fallbackReason: 'offline',
    };
  }

  // 2. No AI keys configured at all -> seamless local curated bank
  if (!geminiKey && !openRouterKey && !groqKey) {
    return {
      text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
      source: 'fallback',
      fallbackReason: 'no-key',
    };
  }

  const timeContext = getIsraelTimeContext();

  // 3. Local cache hit (skipped when user explicitly clicks Generate / Regenerate)
  const cacheKey = buildCacheKey(
    modelChoice,
    mode,
    vibe,
    personalNote,
    settings.personalContext,
    writingStyle,
    timeContext.bucket
  );
  if (!forceRegenerate) {
    const cached = getCachedGeneration(cacheKey);
    if (cached && cached.text.trim() !== excludeText?.trim()) {
      return {
        text: cached.text,
        source: 'ai',
        modelUsed: cached.modelUsed,
        fallbackReason: null,
        fromCache: true,
      };
    }
  }

  const systemInstruction = buildSystemInstruction(writingStyle, settings.personalContext);
  const userPrompt = buildUserPrompt(
    mode,
    vibe,
    personalNote,
    recentHistory,
    timeContext.label
  );

  let sawQuotaLimit = false;
  let lastError = '';
  let attemptedAnyModel = false;

  const runWaterfallPass = async (): Promise<GenerationResult | null> => {
    // ---- STAGE 1: Google Gemini (Strong Models First) ----
    if (geminiKey) {
      let candidates: string[] = [];
      if (modelChoice !== 'auto') {
        candidates.push(modelChoice);
      } else {
        const cachedBest = loadDetectedModel(geminiKey);
        if (cachedBest && !isOnCooldown(`gemini:${cachedBest}`)) {
          candidates.push(cachedBest);
        }
      }

      if (candidates.length === 0) {
        onProgress?.('בודק מודלים זמינים ב-Gemini...', 'Gemini');
        const { models: discovered } = await discoverModelsForKey(geminiKey);
        if (discovered.length > 0) {
          candidates = Array.from(new Set([...candidates, ...discovered]));
        }
      }

      candidates = Array.from(new Set([...candidates, ...STATIC_GEMINI_STRONG]));

      if (hasSecondaryProviders) {
        candidates = candidates.filter((m) => !/lite|2\.0-flash/i.test(m));
      }

      for (const modelId of candidates.slice(0, hasSecondaryProviders ? 3 : 6)) {
        const coolKey = `gemini:${modelId}`;
        if (isOnCooldown(coolKey)) continue;

        attemptedAnyModel = true;
        const label = formatModelDisplayName(modelId);
        onProgress?.(`כותב עם ${label}...`, label);
        try {
          const { text, status, errorMessage } = await callSingleGeminiModel(
            modelId,
            geminiKey,
            systemInstruction,
            userPrompt,
            mode
          );

          if (text) {
            if (modelChoice === 'auto') saveDetectedModel(geminiKey, modelId);
            setCachedGeneration(cacheKey, text, modelId);
            return { text, source: 'ai', modelUsed: modelId, fallbackReason: null };
          }

          if (errorMessage) lastError = errorMessage;
          if (status === 429) {
            sawQuotaLimit = true;
            setCooldown(coolKey, 45_000); // Short 45s cooldown only on real 429
            continue;
          }
          if (status === 404) {
            setCooldown(coolKey, 300_000);
            continue;
          }
          if (status === 401 || (status === 400 && errorMessage && /api key/i.test(errorMessage))) {
            lastError = 'מפתח Gemini לא תקין';
            break;
          }
        } catch {
          // Do not lock out model on transient timeout — just try next
          continue;
        }
      }
    }

    // ---- STAGE 2: OpenRouter Free Models (DeepSeek, Llama 70B, Mistral) ----
    if (openRouterKey) {
      const orModels = await discoverOpenRouterFreeModels(openRouterKey);
      for (const modelId of orModels.slice(0, 3)) {
        const tagged = `openrouter:${modelId}`;
        if (isOnCooldown(tagged)) continue;

        attemptedAnyModel = true;
        const label = formatModelDisplayName(tagged);
        onProgress?.(`כותב עם ${label}...`, label);
        try {
          const { text, status, errorMessage } = await callOpenRouterModel(
            modelId,
            openRouterKey,
            systemInstruction,
            userPrompt,
            mode
          );

          if (text) {
            setCachedGeneration(cacheKey, text, tagged);
            return { text, source: 'ai', modelUsed: tagged, fallbackReason: null };
          }

          if (errorMessage) lastError = errorMessage;
          if (status === 429) {
            sawQuotaLimit = true;
            setCooldown(tagged, 45_000);
            continue;
          }
          if (status === 404) {
            setCooldown(tagged, 300_000);
            continue;
          }
          if (status === 401 || status === 403) {
            lastError = 'מפתח OpenRouter לא תקין';
            break;
          }
        } catch {
          continue;
        }
      }
    }

    // ---- STAGE 3: Groq (Ultra-Fast Generous Free Tier: Llama 70B, Llama 4 Maverick, Kimi K2) ----
    if (groqKey) {
      const groqModels = await discoverGroqModels(groqKey);
      for (const modelId of groqModels.slice(0, 3)) {
        const tagged = `groq:${modelId}`;
        if (isOnCooldown(tagged)) continue;

        attemptedAnyModel = true;
        const label = formatModelDisplayName(tagged);
        onProgress?.(`כותב עם ${label}...`, label);
        try {
          const { text, status, errorMessage } = await callGroqModel(
            modelId,
            groqKey,
            systemInstruction,
            userPrompt,
            mode
          );

          if (text) {
            setCachedGeneration(cacheKey, text, tagged);
            return { text, source: 'ai', modelUsed: tagged, fallbackReason: null };
          }

          if (errorMessage) lastError = errorMessage;
          if (status === 429) {
            sawQuotaLimit = true;
            setCooldown(tagged, 45_000);
            continue;
          }
          if (status === 404) {
            setCooldown(tagged, 300_000);
            continue;
          }
          if (status === 401 || status === 403) {
            lastError = 'מפתח Groq לא תקין';
            break;
          }
        } catch {
          continue;
        }
      }
    }

    return null;
  };

  let passResult = await runWaterfallPass();

  // Never jump straight to local bank just because every model was sitting on cooldown
  if (!passResult && !attemptedAnyModel) {
    modelCooldownUntil.clear();
    passResult = await runWaterfallPass();
  }

  if (passResult) {
    return passResult;
  }

  // ---- STAGE 4: Curated Local Hebrew Bank ----
  return {
    text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
    source: 'fallback',
    fallbackReason: sawQuotaLimit ? 'quota' : 'error',
    errorDetail: lastError || undefined,
  };
}
