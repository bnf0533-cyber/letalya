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
 * Ordered from strongest flagship to highest-availability free-tier model.
 * - gemini-4-carbon & gemini-4-neon: Paid API tier flagship reasoning models
 * - gemini-4-hydrogen: Strongest Gemini 4 model available on both Free & Paid tiers
 * - gemini-3.8-flash: High-quota fallback model
 */
const MODEL_PRIORITY_CHAIN = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
] as const;

const VIBE_PROMPT_MAP: Record<VibeType, string> = {
  romantic: 'רומנטי, אינטימי, אמיתי ומחובר — אהבה שקטה וכנה בלי דרמה מוגזמת',
  playful: 'קליל, שנון, מצחיק בקטנה ומפלרטט בטבעיות כמו בזוגיות אמיתית',
  appreciation: 'הערכה אמיתית וכנה על מי שהיא ועל הדברים הקטנים והגדולים ביום-יום',
  missing: 'געגוע פשוט ואמיתי — הרצון להיות איתה כבר ולהיפגש',
};

export interface GenerationResult {
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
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

function buildCacheKey(
  model: GeminiModelChoice,
  mode: MessageMode,
  vibe: VibeType,
  note: string,
  context: string,
  writingStyle: string
): string {
  return [
    model,
    mode,
    vibe,
    note.trim().toLowerCase(),
    context.trim().slice(0, 60).toLowerCase(),
    writingStyle.trim().slice(0, 60).toLowerCase(),
  ].join('|');
}

/**
 * Selects a curated Hebrew fallback message matching mode & vibe,
 * prioritizing items not recently sent and different from currently displayed text.
 */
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

function buildSystemInstruction(writingStyle: string, personalContext: string): string {
  const rules = [
    'אתה כותב הודעות וואטסאפ ומכתבי אהבה קצרים מבעל ישראלי לאשתו, טליה.',
    'המטרה העליונה היא אותנטיות מוחלטת: שהטקסט יישמע 100% כמו גבר אמיתי שכתב מהלב בווטסאפ, ובשום אופן לא כמו AI, לא כמו ברכת יום הולדת מגוגל ולא כמו תרגום מאנגלית.',
    '',
    'כללי ברזל לאותנטיות:',
    '- עברית ישראלית מדוברת, טבעית, חמה וישירה בגובה העיניים. לא שפה מליצית או פואטית מדי.',
    '- אסור בהחלט להשתמש בקלישאות AI שחוקות כמו: "לעצור רגע בתוך כל הרעש", "מילים לא יכולות להסביר", "שילוב נדיר של...", "האור בחיי", "זכיתי בפיס", "לא מובן לי מאליו", "העוגן שלי", "כל פרק בחיים".',
    '- אסור להשתמש במקף ארוך (—) ואסור להשתמש ברשימות סימטריות של שלושה תיאורים ("החיוך שלך, הצחוק שלך, המבט שלך").',
    '- גוון בפתיחות ובסיומות: אל תפתח תמיד ב"טליה שלי," ואל תסיים תמיד ב"אוהב אותך המון". לפעמים תיכנס ישר למחשבה, לפעמים משפט קצר בסוף בלי חתימה רשמית.',
    '- התמקד בתחושה אמיתית, כנות שקטה ופרטים אנושיים קטנים במקום הצהרות ענקיות.',
    '- אימוג׳ים: רק אם זה ממש טבעי ובמידה (מקסימום אחד, או בכלל בלי — במיוחד במכתב יומי).',
    '- החזר אך ורק את גוף ההודעה המוכן לשליחה בוואטסאפ, ללא כותרות, מירכאות או הסברים.',
  ];

  if (writingStyle.trim()) {
    rules.push(
      '',
      `סגנון הדיבור והכתיבה האישי של הבעל (חקה בדיוק את הטון, הכינויים, קצב המשפטים והשימוש באימוג׳ים):`,
      writingStyle.trim().slice(0, 320)
    );
  }

  if (personalContext.trim()) {
    rules.push(
      '',
      `פרטים אישיים על הזוגיות (שלב בעדינות ורק כשזה מרגיש טבעי, אל תדחף את כל הפרטים יחד):`,
      personalContext.trim().slice(0, 260)
    );
  }

  return rules.join('\n');
}

function buildUserPrompt(
  mode: MessageMode,
  vibe: VibeType,
  personalNote: string,
  recentHistory: SentMessage[]
): string {
  const lengthRule =
    mode === 'letter'
      ? 'מכתב יומי אמיתי וקרוב (2–3 פסקאות קצרות, בערך 100–140 מילים).'
      : 'הודעת וואטסאפ קצרה וטבעית לאמצע היום (1–2 משפטים בלבד).';

  const parts: string[] = [
    `סוג ההודעה: ${lengthRule}`,
    `אווירה: ${VIBE_PROMPT_MAP[vibe]}.`,
  ];

  if (personalNote.trim()) {
    parts.push(`הקשר ספציפי להיום לשלב בטבעיות (בלי להישמע מאולץ): "${personalNote.trim()}".`);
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

function getCandidateModels(choice: GeminiModelChoice, apiKey: string): string[] {
  if (choice !== 'auto') {
    const idx = MODEL_PRIORITY_CHAIN.indexOf(choice);
    if (idx === -1) return [choice, 'gemini-4-hydrogen', 'gemini-3.8-flash'];
    return [...MODEL_PRIORITY_CHAIN.slice(idx)];
  }

  const detected = loadDetectedModel(apiKey);
  if (detected) {
    const idx = MODEL_PRIORITY_CHAIN.indexOf(detected as (typeof MODEL_PRIORITY_CHAIN)[number]);
    if (idx !== -1) {
      return [...MODEL_PRIORITY_CHAIN.slice(idx)];
    }
  }

  return [...MODEL_PRIORITY_CHAIN];
}

async function callSingleModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<{ text?: string; status: number }> {
  const url = `${GEMINI_API_BASE}/${modelId}:generateContent?key=${encodeURIComponent(apiKey)}`;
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
        // Generous ceiling because Gemini 4 & 3.8 include internal reasoning tokens
        maxOutputTokens: mode === 'letter' ? 2048 : 1024,
      },
    }),
  });

  if (!response.ok) {
    return { status: response.status };
  }

  const data = await response.json();
  const generatedText: string | undefined =
    data?.candidates?.[0]?.content?.parts
      ?.filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
      .trim();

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

  // 3. Local cache hit (skipped when user explicitly clicks Regenerate)
  const cacheKey = buildCacheKey(
    modelChoice,
    mode,
    vibe,
    personalNote,
    settings.personalContext,
    writingStyle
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

  // 4. Call the strongest available Gemini model for this API key
  const systemInstruction = buildSystemInstruction(writingStyle, settings.personalContext);
  const userPrompt = buildUserPrompt(mode, vibe, personalNote, recentHistory);

  const candidates = getCandidateModels(modelChoice, apiKey);
  let sawQuotaLimit = false;

  for (const modelId of candidates) {
    try {
      const { text, status } = await callSingleModel(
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

      if (status === 429) {
        sawQuotaLimit = true;
        continue;
      }

      if (status === 400 || status === 403 || status === 404) {
        continue;
      }

      if (status === 401) {
        break;
      }
    } catch {
      break;
    }
  }

  return {
    text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
    source: 'fallback',
    fallbackReason: sawQuotaLimit ? 'quota' : 'error',
  };
}
