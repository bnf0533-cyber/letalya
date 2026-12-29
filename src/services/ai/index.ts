import fallbackBank from '../../data/fallbackMessages.json';
import {
  formatModelDisplayName,
  type FallbackItem,
  type FallbackReason,
  type GeminiModelChoice,
  type IntimateOptions,
  type LocationStatus,
  type MessageMode,
  type MessageSource,
  type ModelAttemptError,
  type SentMessage,
  type UserSettings,
  type VibeType,
} from '../../types';
import {
  getCachedGeneration,
  loadDetectedModel,
  saveDetectedModel,
  setCachedGeneration,
} from '../storage';
import {
  buildIntimateUserPrompt,
  buildSystemInstruction,
  buildUserPrompt,
  getIsraelTimeContext,
} from './prompts';
import {
  callGeminiModel,
  callGroqModel,
  callOpenRouterModel,
  discoverGeminiModels,
  discoverGroqModels,
  discoverOpenRouterModels,
  STATIC_GEMINI_STRONG,
  testApiKeyConnection,
  testGroqConnection,
  testOpenRouterConnection,
  type ApiTestResult,
} from './providers';

export {
  testApiKeyConnection,
  testGroqConnection,
  testOpenRouterConnection,
  type ApiTestResult,
};

export interface GenerationResult {
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
  errorDetail?: string;
  providerErrors?: ModelAttemptError[];
  fromCache?: boolean;
}

export interface GenerateOptions {
  mode: MessageMode;
  vibe: VibeType;
  personalNote: string;
  location?: LocationStatus;
  settings: UserSettings;
  recentHistory: SentMessage[];
  forceRegenerate?: boolean;
  excludeText?: string;
  intimateOptions?: IntimateOptions;
  onProgress?: (statusText: string, modelLabel?: string) => void;
}

const modelCooldownUntil = new Map<string, number>();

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

function buildCacheKey(
  model: GeminiModelChoice,
  mode: MessageMode,
  vibe: VibeType,
  note: string,
  context: string,
  writingStyle: string,
  timeBucket: string,
  location: LocationStatus = 'none'
): string {
  return [
    model,
    mode,
    vibe,
    location,
    timeBucket,
    note.trim().toLowerCase(),
    context.trim().slice(0, 60).toLowerCase(),
    writingStyle.trim().slice(0, 60).toLowerCase(),
  ].join('|');
}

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
  if (openRouterKey) return 'OpenRouter (DeepSeek/Llama)';
  if (groqKey) return 'Groq • Llama 3.3 70B';
  return 'מאגר מקומי';
}

export function lookupCachedMessage(
  mode: MessageMode,
  vibe: VibeType,
  personalNote: string,
  settings: UserSettings,
  location: LocationStatus = 'none'
): { text: string; modelUsed?: string } | null {
  const timeContext = getIsraelTimeContext();
  const key = buildCacheKey(
    settings.geminiModel ?? 'auto',
    mode,
    vibe,
    personalNote,
    settings.personalContext,
    settings.writingStyle ?? '',
    timeContext.bucket,
    location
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

export async function generateLoveMessage(options: GenerateOptions): Promise<GenerationResult> {
  const {
    mode,
    vibe,
    personalNote,
    location = 'none',
    settings,
    recentHistory,
    forceRegenerate = false,
    excludeText,
    intimateOptions,
    onProgress,
  } = options;

  const geminiKey = settings.geminiApiKey.trim();
  const openRouterKey = (settings.openRouterApiKey ?? '').trim();
  const groqKey = (settings.groqApiKey ?? '').trim();
  const hasSecondaryProviders = Boolean(openRouterKey || groqKey);
  const modelChoice = settings.geminiModel ?? 'auto';
  const writingStyle = settings.writingStyle ?? '';

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
      source: 'fallback',
      fallbackReason: 'offline',
    };
  }

  if (!geminiKey && !openRouterKey && !groqKey) {
    return {
      text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
      source: 'fallback',
      fallbackReason: 'no-key',
    };
  }

  const timeContext = getIsraelTimeContext();
  const intimateSig = intimateOptions
    ? `|intimate:${intimateOptions.pace}:${intimateOptions.boldness}:${intimateOptions.angle}:${intimateOptions.timing}:${intimateOptions.length}`
    : '';
  const cacheKey =
    buildCacheKey(
      modelChoice,
      mode,
      vibe,
      personalNote,
      settings.personalContext,
      writingStyle,
      timeContext.bucket,
      location
    ) + intimateSig;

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
  const userPrompt = intimateOptions
    ? buildIntimateUserPrompt(intimateOptions, personalNote, recentHistory, timeContext.label, location)
    : buildUserPrompt(mode, vibe, personalNote, recentHistory, timeContext.label, location);

  const classifyAttemptError = (
    provider: 'Gemini' | 'OpenRouter' | 'Groq',
    model: string,
    status: number | undefined,
    rawMessage: string
  ): ModelAttemptError => {
    const cleanRaw = (rawMessage || (status ? `HTTP ${status}` : 'Unknown error')).trim();
    const isAuth =
      status === 401 ||
      status === 403 ||
      (status === 400 && /api[_ ]?key|invalid.*key|expired|unauthorized|permission/i.test(cleanRaw)) ||
      /api[_ ]?key.*invalid|api key expired|invalid api key|incorrect api key/i.test(cleanRaw);

    if (isAuth) {
      return {
        provider,
        model,
        status,
        category: 'auth',
        summaryHe: `🔑 מפתח ${provider} לא תקין או פג תוקף — צריך להחליף בהגדרות`,
        rawError: cleanRaw,
      };
    }

    if (status === 429) {
      const isPaidOnly = /limit:\s*0/i.test(cleanRaw);
      return {
        provider,
        model,
        status,
        category: 'quota',
        summaryHe: isPaidOnly
          ? '🔒 מודל בתשלום בלבד (limit: 0 בחינמי)'
          : '⏳ נגמרה המכסה הזמנית (Rate Limit 429)',
        rawError: cleanRaw,
      };
    }

    if (status === 404) {
      return {
        provider,
        model,
        status,
        category: 'not-found',
        summaryHe: '🚫 המודל לא זמין או הוסר (404)',
        rawError: cleanRaw,
      };
    }

    if (/abort|timeout|timed out/i.test(cleanRaw)) {
      return {
        provider,
        model,
        status,
        category: 'timeout',
        summaryHe: '⏱️ המודל לא ענה בזמן (Timeout)',
        rawError: cleanRaw,
      };
    }

    if (/failed to fetch|network|load failed/i.test(cleanRaw)) {
      return {
        provider,
        model,
        status,
        category: 'network',
        summaryHe: '📡 שגיאת רשת / חיבור לשרת',
        rawError: cleanRaw,
      };
    }

    if (status === 503) {
      return {
        provider,
        model,
        status,
        category: 'quota',
        summaryHe: `🔥 עומס זמני בשרתי ${provider} (HTTP 503) — זמני בלבד`,
        rawError: cleanRaw,
      };
    }

    return {
      provider,
      model,
      status,
      category: 'other',
      summaryHe: status ? `⚠️ שגיאת שרת (HTTP ${status})` : '⚠️ המודל החזיר תשובה ריקה / לא תקינה',
      rawError: cleanRaw,
    };
  };

  let sawQuotaLimit = false;
  let lastError = '';
  let attemptedAnyModel = false;
  const attemptErrors: ModelAttemptError[] = [];

  const recordError = (err: ModelAttemptError) => {
    attemptErrors.push(err);
    lastError = `${err.model}: ${err.summaryHe}`;
  };

  const runWaterfallPass = async (): Promise<GenerationResult | null> => {
    // Stage 1: Gemini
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
        const { models: discovered, error: discoverErr } = await discoverGeminiModels(geminiKey);
        if (discovered.length > 0) {
          candidates = Array.from(new Set([...candidates, ...discovered]));
        } else if (discoverErr && /api[_ ]?key|invalid|expired|401|403/i.test(discoverErr)) {
          recordError(classifyAttemptError('Gemini', 'Gemini API', 401, discoverErr));
        }
      }

      candidates = Array.from(new Set([...candidates, ...STATIC_GEMINI_STRONG]));
      if (hasSecondaryProviders) {
        candidates = candidates.filter((m) => !/2\.0-flash/i.test(m));
      }

      for (const modelId of candidates.slice(0, 6)) {
        const coolKey = `gemini:${modelId}`;
        if (isOnCooldown(coolKey)) continue;

        attemptedAnyModel = true;
        const label = formatModelDisplayName(modelId);
        onProgress?.(`כותב עם ${label}...`, label);
        try {
          const { text, status, errorMessage } = await callGeminiModel(
            modelId,
            geminiKey,
            systemInstruction,
            userPrompt,
            mode
          );
          if (text) {
            if (modelChoice === 'auto') saveDetectedModel(geminiKey, modelId);
            setCachedGeneration(cacheKey, text, modelId);
            return {
              text,
              source: 'ai',
              modelUsed: modelId,
              fallbackReason: null,
              providerErrors: attemptErrors.length > 0 ? [...attemptErrors] : undefined,
            };
          }
          const errObj = classifyAttemptError(
            'Gemini',
            label,
            status,
            errorMessage || `HTTP ${status} (תשובה ריקה)`
          );
          recordError(errObj);

          if (status === 429) {
            const isPaidOnlyLimitZero = Boolean(errorMessage && /limit:\s*0/i.test(errorMessage));
            if (isPaidOnlyLimitZero) {
              setCooldown(coolKey, 86_400_000);
            } else {
              sawQuotaLimit = true;
              setCooldown(coolKey, 45_000);
            }
            continue;
          }
          if (status === 404) {
            setCooldown(coolKey, 300_000);
            continue;
          }
          if (errObj.category === 'auth') {
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Network/Timeout error';
          recordError(classifyAttemptError('Gemini', label, undefined, msg));
          continue;
        }
      }
    }

    // Stage 2: OpenRouter Free
    if (openRouterKey) {
      const orModels = await discoverOpenRouterModels(openRouterKey);
      for (const modelId of orModels.slice(0, 4)) {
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
            return {
              text,
              source: 'ai',
              modelUsed: tagged,
              fallbackReason: null,
              providerErrors: attemptErrors.length > 0 ? [...attemptErrors] : undefined,
            };
          }
          const errObj = classifyAttemptError(
            'OpenRouter',
            label,
            status,
            errorMessage || `HTTP ${status} (תשובה ריקה)`
          );
          recordError(errObj);

          if (status === 429) {
            sawQuotaLimit = true;
            setCooldown(tagged, 45_000);
            continue;
          }
          if (status === 404) {
            setCooldown(tagged, 300_000);
            continue;
          }
          if (errObj.category === 'auth') {
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Network/Timeout error';
          recordError(classifyAttemptError('OpenRouter', label, undefined, msg));
          continue;
        }
      }
    }

    // Stage 3: Groq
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
            return {
              text,
              source: 'ai',
              modelUsed: tagged,
              fallbackReason: null,
              providerErrors: attemptErrors.length > 0 ? [...attemptErrors] : undefined,
            };
          }
          const errObj = classifyAttemptError(
            'Groq',
            label,
            status,
            errorMessage || `HTTP ${status} (תשובה ריקה)`
          );
          recordError(errObj);

          if (status === 429) {
            sawQuotaLimit = true;
            setCooldown(tagged, 45_000);
            continue;
          }
          if (status === 404) {
            setCooldown(tagged, 300_000);
            continue;
          }
          if (errObj.category === 'auth') {
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Network/Timeout error';
          recordError(classifyAttemptError('Groq', label, undefined, msg));
          continue;
        }
      }
    }

    return null;
  };

  let passResult = await runWaterfallPass();
  if (!passResult && !attemptedAnyModel) {
    modelCooldownUntil.clear();
    passResult = await runWaterfallPass();
  }
  if (passResult) return passResult;

  return {
    text: pickFallbackMessage(mode, vibe, recentHistory, excludeText),
    source: 'fallback',
    fallbackReason: sawQuotaLimit ? 'quota' : 'error',
    errorDetail: lastError || undefined,
    providerErrors: attemptErrors.length > 0 ? attemptErrors : undefined,
  };
}
