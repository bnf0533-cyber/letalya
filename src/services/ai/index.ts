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

  let sawQuotaLimit = false;
  let lastError = '';
  let attemptedAnyModel = false;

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
        const { models: discovered } = await discoverGeminiModels(geminiKey);
        if (discovered.length > 0) {
          candidates = Array.from(new Set([...candidates, ...discovered]));
        }
      }

      candidates = Array.from(new Set([...candidates, ...STATIC_GEMINI_STRONG]));
      if (hasSecondaryProviders) {
        candidates = candidates.filter((m) => !/lite|2\.0-flash/i.test(m));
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
            return { text, source: 'ai', modelUsed: modelId, fallbackReason: null };
          }
          if (errorMessage) lastError = errorMessage;
          if (status === 429) {
            const isPaidOnlyLimitZero = Boolean(errorMessage && /limit:\s*0/i.test(errorMessage));
            if (isPaidOnlyLimitZero) {
              // Model is paid-only (limit: 0 on Free Tier) — skip for 24h immediately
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
          if (status === 401 || (status === 400 && errorMessage && /api key/i.test(errorMessage))) {
            lastError = 'מפתח Gemini לא תקין';
            break;
          }
        } catch {
          continue;
        }
      }
    }

    // Stage 2: OpenRouter Free
    if (openRouterKey) {
      const orModels = await discoverOpenRouterModels(openRouterKey);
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
  };
}
