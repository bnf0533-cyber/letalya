import fallbackBank from '../data/fallbackMessages.json';
import type {
  FallbackItem,
  FallbackReason,
  GeminiModelChoice,
  MessageMode,
  MessageSource,
  SentMessage,
  UserSettings,
  VibeType,
} from '../types';
import {
  getCachedGeneration,
  loadDetectedModel,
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
}

export interface ApiTestResult {
  ok: boolean;
  bestModel?: string;
  availableModels: string[];
  error?: string;
}

function sanitizeOutput(raw: string): string {
  return raw
    // Strip <think>...</think> blocks emitted by reasoning models (DeepSeek R1 / Qwen3)
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^["״']+|["״']+$/g, '')
    .replace(/\s*—\s*/g, ', ')
    .trim();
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
  try {
    const res = await fetch(`${GEMINI_API_BASE}?key=${encodeURIComponent(apiKey)}`);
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

    return { models: Array.from(new Set(ranked)) };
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
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        maxOutputTokens: mode === 'letter' ? 2048 : 1024,
      },
    }),
  });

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
  if (/vision|vl-|embed|image|audio|guard|whisper|coder/i.test(name)) return -1;

  if (name.includes('deepseek-v3') || name.includes('deepseek-chat')) return 1000;
  if (name.includes('deepseek-r1') && !name.includes('distill')) return 960;
  if (name.includes('qwen3-235b') || name.includes('qwen-2.5-72b') || name.includes('qwen3-32b')) {
    return 940;
  }
  if (name.includes('gemini-2.5-pro') || name.includes('gemini-2.5-flash')) return 920;
  if (name.includes('llama-3.3-70b') || name.includes('llama-4-maverick')) return 900;
  if (name.includes('mistral-small') || name.includes('mistral-large')) return 850;
  if (name.includes('deepseek')) return 820;
  if (name.includes('qwen')) return 800;
  if (name.includes('gemma-3-27b')) return 780;
  if (name === 'openrouter/free') return 700;
  return 400;
}

async function discoverOpenRouterFreeModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(`${OPENROUTER_API_BASE}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [...STATIC_OPENROUTER_FREE];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreOpenRouterFreeModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    return Array.from(new Set([...ranked.slice(0, 6), 'openrouter/free', ...STATIC_OPENROUTER_FREE]));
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
  const response = await fetch(`${OPENROUTER_API_BASE}/chat/completions`, {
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
      max_tokens: mode === 'letter' ? 1200 : 400,
      temperature: 0.85,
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
  return { text: rawText ? sanitizeOutput(rawText) : undefined, status: response.status };
}

// ---------- Groq (Ultra-Fast Generous Free Tier: Kimi K2, Qwen, Llama 70B) ----------

function scoreGroqModel(id: string): number {
  const name = id.toLowerCase();
  // Exclude non-text models AND small Qwen models that produce broken Hebrew
  if (/whisper|tts|guard|embed|distil|playai|orpheus|compound|qwen/i.test(name)) return -1;

  if (name.includes('llama-3.3-70b')) return 1000;
  if (name.includes('llama-4-maverick')) return 960;
  if (name.includes('kimi-k2')) return 920;
  if (name.includes('llama-4-scout')) return 860;
  if (name.includes('deepseek')) return 840;
  if (name.includes('llama-3.1-8b')) return 400;
  return 200;
}

async function discoverGroqModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(`${GROQ_API_BASE}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [...STATIC_GROQ_MODELS];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreGroqModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    return Array.from(new Set([...ranked.slice(0, 5), ...STATIC_GROQ_MODELS]));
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
  const response = await fetch(`${GROQ_API_BASE}/chat/completions`, {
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
      max_tokens: mode === 'letter' ? 1200 : 400,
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
  return { text: rawText ? sanitizeOutput(rawText) : undefined, status: response.status };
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
    'אתה כותב הודעות וואטסאפ ומכתבי אהבה קצרים מבעל ישראלי לאשתו, טליה.',
    'המטרה העליונה היא אותנטיות מוחלטת והתאמה מלאה למציאות: שהטקסט יישמע 100% כמו גבר אמיתי שכתב מהלב בווטסאפ, ובשום אופן לא כמו AI, לא כמו ברכת יום הולדת מגוגל ולא כמו תרגום מאנגלית.',
    '',
    'כללי ברזל להקשר, זמן ואורח חיים (חובה להקפיד על כל סעיף):',
    '- קרא בעיון את היום והשעה הנוכחיים בישראל שתקבל בהודעת המשתמש, והתאם את הטקסט בדיוק לזמן הזה. אם היום יום ראשון/שני/שלישי/רביעי/חמישי, אסור לכתוב "ערב שבת" או "מוצאי שבת"!',
    '- במוצאי שבת: כתוב ברוח של מוצאי שבת, שבוע טוב ותחילת שבוע חדש אחרי השבת. לעולם אל תכתוב במוצאי שבת או בלילה דברים כמו "יוצא מהעבודה", "באמצע היום", "נחכה לערב" או "המשך יום נעים".',
    '- בערב או בלילה: אל תכתוב "יום עבודה" או "המשך יום מוצלח". בבוקר: כתוב ברוח של פתיחת יום.',
    '- כבד באופן מוחלט את אורח החיים, הערכים והפרטים האישיים שמוזנים למטה (למשל אורח חיים חרדי / דתי / שומר שבת, שפה צנועה, חמה ומכבדת).',
    '- לעולם אל תמציא תרחישים, מקומות או פעילויות שלא הוזכרו ועלולים לא להתאים למציאות או לאורח החיים (כמו "יוצא מהמשרד", "בית קפה", "סרט" וכו׳). אם אין פרט ספציפי, כתוב על הרגש האמיתי ועל הזוגיות בלי להמציא סיפורים.',
    '',
    'כללי ברזל לעברית תקנית, סגנון ואותנטיות:',
    '- הדובר הוא גבר (זכר) שכותב לאשתו (נקבה). הקפד ב-100% על לשון זכר ונקבה נכונה ועברית ישראלית טבעית לגמרי (בלי תרגום מילולי מאנגלית ובלי מילים משובשות).',
    '- עברית ישראלית מדוברת, טבעית, חמה וישירה בגובה העיניים. לא שפה מליצית או פואטית מדי.',
    '- אסור בהחלט להשתמש בקלישאות AI שחוקות כמו: "לעצור רגע בתוך כל הרעש", "מילים לא יכולות להסביר", "שילוב נדיר של...", "האור בחיי", "זכיתי בפיס", "לא מובן לי מאליו", "העוגן שלי", "כל פרק בחיים".',
    '- אסור בהחלט להשתמש במקף ארוך (—) או בקו מפריד מיותר, ואסור להשתמש ברשימות סימטריות של שלושה תיאורים ("החיוך שלך, הצחוק שלך, המבט שלך").',
    '- גוון בפתיחות ובסיומות: אל תפתח תמיד ב"טליה שלי," ואל תסיים תמיד ב"אוהב אותך המון". לפעמים תיכנס ישר למחשבה, לפעמים משפט קצר בסוף בלי חתימה רשמית.',
    '- התמקד בתחושה אמיתית, כנות שקטה ופרטים אנושיים קטנים במקום הצהרות ענקיות.',
    '- אימוג׳ים: רק אם זה ממש טבעי ובמידה (מקסימום אחד, או בכלל בלי, במיוחד במכתב יומי).',
    '- החזר אך ורק את גוף ההודעה המוכן לשליחה בוואטסאפ, ללא כותרות, מירכאות או הסברים.',
  ];

  if (personalContext.trim()) {
    rules.push(
      '',
      'פרטים אישיים, אורח חיים והקשר אמיתי על הבעל והזוגיות (קרא היטב ופעל לפיהם כבסיס לכל הודעה):',
      personalContext.trim().slice(0, 320)
    );
  }

  if (writingStyle.trim()) {
    rules.push(
      '',
      'סגנון הדיבור והכתיבה האישי של הבעל (חקה בדיוק את הטון, הכינויים, קצב המשפטים והשימוש באימוג׳ים):',
      writingStyle.trim().slice(0, 320)
    );
  }

  return rules.join('\n');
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
      ? 'מכתב יומי אמיתי וקרוב (2 עד 3 פסקאות קצרות, בערך 100 עד 140 מילים).'
      : 'הודעת וואטסאפ קצרה וטבעית (1 עד 2 משפטים בלבד).';

  const parts: string[] = [
    `הזמן והיום עכשיו: ${timeLabel}.`,
    `סוג ההודעה: ${lengthRule}`,
    `אווירה: ${VIBE_PROMPT_MAP[vibe]}.`,
  ];

  if (personalNote.trim()) {
    parts.push(`הקשר ספציפי לעכשיו לשלב בטבעיות (בלי להישמע מאולץ): "${personalNote.trim()}".`);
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

  // ---- STAGE 1: Google Gemini (Strong Models First) ----
  if (geminiKey) {
    let candidates: string[] = [];
    if (modelChoice !== 'auto') {
      candidates.push(modelChoice);
    } else {
      const cachedBest = loadDetectedModel(geminiKey);
      if (cachedBest) candidates.push(cachedBest);
    }

    if (candidates.length === 0 || modelChoice === 'auto') {
      const { models: discovered } = await discoverModelsForKey(geminiKey);
      if (discovered.length > 0) {
        candidates = Array.from(new Set([...candidates, ...discovered]));
      }
    }

    candidates = Array.from(new Set([...candidates, ...STATIC_GEMINI_STRONG]));

    // If user also has OpenRouter or Groq, skip weak Flash-Lite / 2.0 models and jump straight to stronger providers!
    if (hasSecondaryProviders) {
      candidates = candidates.filter((m) => !/lite|2\.0-flash/i.test(m));
    }

    for (const modelId of candidates.slice(0, hasSecondaryProviders ? 4 : 7)) {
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
          continue;
        }
        if (status === 401 || (status === 400 && errorMessage && /api key/i.test(errorMessage))) {
          lastError = 'מפתח Gemini לא תקין';
          break;
        }
      } catch {
        break;
      }
    }
  }

  // ---- STAGE 2: OpenRouter Free Models (DeepSeek, Qwen, Llama, Mistral) ----
  if (openRouterKey) {
    const orModels = await discoverOpenRouterFreeModels(openRouterKey);
    for (const modelId of orModels.slice(0, 4)) {
      try {
        const { text, status, errorMessage } = await callOpenRouterModel(
          modelId,
          openRouterKey,
          systemInstruction,
          userPrompt,
          mode
        );

        if (text) {
          const tagged = `openrouter:${modelId}`;
          setCachedGeneration(cacheKey, text, tagged);
          return { text, source: 'ai', modelUsed: tagged, fallbackReason: null };
        }

        if (errorMessage) lastError = errorMessage;
        if (status === 429) {
          sawQuotaLimit = true;
          continue;
        }
        if (status === 401 || status === 403) {
          lastError = 'מפתח OpenRouter לא תקין';
          break;
        }
      } catch {
        break;
      }
    }
  }

  // ---- STAGE 3: Groq (Ultra-Fast Generous Free Tier: Kimi K2, Qwen, Llama 70B) ----
  if (groqKey) {
    const groqModels = await discoverGroqModels(groqKey);
    for (const modelId of groqModels.slice(0, 4)) {
      try {
        const { text, status, errorMessage } = await callGroqModel(
          modelId,
          groqKey,
          systemInstruction,
          userPrompt,
          mode
        );

        if (text) {
          const tagged = `groq:${modelId}`;
          setCachedGeneration(cacheKey, text, tagged);
          return { text, source: 'ai', modelUsed: tagged, fallbackReason: null };
        }

        if (errorMessage) lastError = errorMessage;
        if (status === 429) {
          sawQuotaLimit = true;
          continue;
        }
        if (status === 401 || status === 403) {
          lastError = 'מפתח Groq לא תקין';
          break;
        }
      } catch {
        break;
      }
    }
  }

  // ---- STAGE 4: Curated Local Hebrew Bank ----
  return {
    text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
    source: 'fallback',
    fallbackReason: sawQuotaLimit ? 'quota' : 'error',
    errorDetail: lastError || undefined,
  };
}
