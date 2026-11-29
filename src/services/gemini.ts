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

/**
 * Broad static fallback list ordered from strongest flagship to universally-available free tier,
 * used if listing models fails or as a secondary chain.
 */
const STATIC_MODEL_FALLBACK = [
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
  'gemini-2.0-flash',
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

  // Special awareness for Motzaei Shabbat & Erev Shabbat
  if (weekday === 'Sat' && hour >= 17) {
    return {
      label: `מוצאי שבת, שעה ${timeStr} (תחילת שבוע חדש אחרי שבת)`,
      bucket: `motzash`,
    };
  }
  if (weekday === 'Fri' && hour >= 12) {
    return {
      label: `יום שישי אחר הצהריים / ערב שבת, שעה ${timeStr}`,
      bucket: `erev-shabbat`,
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

/**
 * Checks local cache synchronously without making any network/API call.
 */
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

function scoreModelStrength(id: string): number {
  const name = id.toLowerCase();
  // Exclude non-text / specialized models
  if (
    /embed|tts|image|imagen|veo|audio|live|transcribe|robotics|computer|aqa|bison|gecko|learnlm|decision|omni|gemma|vision|nano/i.test(
      name
    )
  ) {
    return -1;
  }
  if (!name.startsWith('gemini-')) return -1;

  // Prefer flagship / Pro / newest generation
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
  if (name.includes('gemini-2.0-flash') && !name.includes('lite')) return 600;
  if (name.includes('flash-lite')) return 400;
  if (name.includes('pro')) return 650;
  if (name.includes('flash')) return 500;
  return 100;
}

/**
 * Queries Google's free ListModels endpoint for this exact API key and ranks
 * all available text-generation Gemini models from strongest to fastest.
 */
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
      .map((id) => ({ id, score: scoreModelStrength(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    // Deduplicate while keeping order
    return { models: Array.from(new Set(ranked)) };
  } catch (err) {
    return {
      models: [],
      error: err instanceof Error ? err.message : 'שגיאת רשת בבדיקת המפתח',
    };
  }
}

export async function testApiKeyConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, availableModels: [], error: 'לא הוזן מפתח API' };
  }

  const { models, error } = await discoverModelsForKey(cleanKey);
  if (error || models.length === 0) {
    return {
      ok: false,
      availableModels: [],
      error: error || 'המפתח לא החזיר מודלים זמינים',
    };
  }

  // Test the top candidate(s) with a tiny generation ping to confirm actual quota/access
  for (const modelId of models.slice(0, 5)) {
    const { text, status, errorMessage } = await callSingleModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      saveDetectedModel(cleanKey, modelId);
      return {
        ok: true,
        bestModel: modelId,
        availableModels: models.slice(0, 6),
      };
    }
    if (status === 401 || status === 400) {
      if (errorMessage && /api key/i.test(errorMessage)) {
        return { ok: false, availableModels: [], error: 'מפתח ה-API לא תקין' };
      }
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 6),
    error: 'המפתח תקין אבל כל המודלים החזירו שגיאת מכסה/הרשאה כרגע',
  };
}

function buildSystemInstruction(writingStyle: string, personalContext: string): string {
  const rules = [
    'אתה כותב הודעות וואטסאפ ומכתבי אהבה קצרים מבעל ישראלי לאשתו, טליה.',
    'המטרה העליונה היא אותנטיות מוחלטת והתאמה מלאה למציאות: שהטקסט יישמע 100% כמו גבר אמיתי שכתב מהלב בווטסאפ, ובשום אופן לא כמו AI, לא כמו ברכת יום הולדת מגוגל ולא כמו תרגום מאנגלית.',
    '',
    'כללי ברזל להקשר, זמן ואורח חיים (חובה להקפיד על כל סעיף):',
    '- קרא בעיון את היום והשעה הנוכחיים בישראל שתקבל בהודעת המשתמש, והתאם את הטקסט בדיוק לזמן הזה.',
    '- במוצאי שבת: כתוב ברוח של מוצאי שבת, שבוע טוב ותחילת שבוע חדש אחרי השבת. לעולם אל תכתוב במוצאי שבת או בלילה דברים כמו "יוצא מהעבודה", "באמצע היום", "נחכה לערב" או "המשך יום נעים".',
    '- בערב או בלילה: אל תכתוב "יום עבודה" או "המשך יום מוצלח". בבוקר: כתוב ברוח של פתיחת יום.',
    '- כבד באופן מוחלט את אורח החיים, הערכים והפרטים האישיים שמוזנים למטה (למשל אורח חיים חרדי / דתי / שומר שבת, שפה צנועה, חמה ומכבדת).',
    '- לעולם אל תמציא תרחישים, מקומות או פעילויות שלא הוזכרו ועלולים לא להתאים למציאות או לאורח החיים (כמו "יוצא מהמשרד", "בית קפה", "סרט" וכו׳). אם אין פרט ספציפי, כתוב על הרגש האמיתי ועל הזוגיות בלי להמציא סיפורים.',
    '',
    'כללי ברזל לסגנון ואותנטיות:',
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

async function callSingleModel(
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
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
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

  const generatedText: string | undefined =
    data?.candidates?.[0]?.content?.parts
      ?.filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
      .trim()
      // Safety strip of any accidental em-dash
      .replace(/\s*—\s*/g, ', ');

  return { text: generatedText, status: response.status };
}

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

  const apiKey = settings.geminiApiKey.trim();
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

  // 2. Missing API key -> seamless local curated bank
  if (!apiKey) {
    return {
      text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
      source: 'fallback',
      fallbackReason: 'no-key',
    };
  }

  const timeContext = getIsraelTimeContext();

  // 3. Local cache hit (skipped when user explicitly clicks Regenerate)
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

  // 4. Build candidate list dynamically from the user's real API key
  let candidates: string[] = [];

  if (modelChoice !== 'auto') {
    candidates.push(modelChoice);
  } else {
    const cachedBest = loadDetectedModel(apiKey);
    if (cachedBest) {
      candidates.push(cachedBest);
    }
  }

  // Discover live models enabled for this API key (zero quota cost)
  if (candidates.length === 0 || modelChoice === 'auto') {
    const { models: discovered, error: listError } = await discoverModelsForKey(apiKey);
    if (discovered.length > 0) {
      candidates = Array.from(new Set([...candidates, ...discovered]));
    } else if (listError && /api key|invalid|permission/i.test(listError)) {
      return {
        text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
        source: 'fallback',
        fallbackReason: 'error',
        errorDetail: 'מפתח ה-API לא תקין — בדוק אותו בהגדרות',
      };
    }
  }

  // Append broad static fallbacks just in case
  candidates = Array.from(new Set([...candidates, ...STATIC_MODEL_FALLBACK]));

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

  for (const modelId of candidates.slice(0, 8)) {
    try {
      const { text, status, errorMessage } = await callSingleModel(
        modelId,
        apiKey,
        systemInstruction,
        userPrompt,
        mode
      );

      if (text) {
        if (modelChoice === 'auto') {
          saveDetectedModel(apiKey, modelId);
        }
        setCachedGeneration(cacheKey, text, modelId);
        return {
          text,
          source: 'ai',
          modelUsed: modelId,
          fallbackReason: null,
        };
      }

      if (errorMessage) {
        lastError = errorMessage;
      }

      if (status === 429) {
        sawQuotaLimit = true;
        continue;
      }

      if (status === 400 && errorMessage && /api key/i.test(errorMessage)) {
        return {
          text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
          source: 'fallback',
          fallbackReason: 'error',
          errorDetail: 'מפתח ה-API לא תקין — בדוק שהעתקת אותו במלואו',
        };
      }

      if (status === 401) {
        return {
          text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
          source: 'fallback',
          fallbackReason: 'error',
          errorDetail: 'מפתח ה-API נדחה (401)',
        };
      }

      // 400 / 403 / 404 -> model not enabled on this key, try next strongest
      if (status === 400 || status === 403 || status === 404) {
        continue;
      }
    } catch {
      lastError = 'שגיאת רשת בחיבור ל-Gemini';
      break;
    }
  }

  return {
    text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
    source: 'fallback',
    fallbackReason: sawQuotaLimit ? 'quota' : 'error',
    errorDetail: lastError || undefined,
  };
}
