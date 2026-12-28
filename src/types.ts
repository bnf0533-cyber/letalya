export type MessageMode = 'letter' | 'pulse';

export type VibeType =
  | 'romantic'
  | 'playful'
  | 'appreciation'
  | 'missing'
  | 'edgy'
  | 'intimate'
  | 'custom';

export type MessageSource = 'ai' | 'fallback' | 'edited';

export type GeminiModelChoice =
  | 'auto'
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.8-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export type FallbackReason =
  | 'no-key'
  | 'offline'
  | 'quota'
  | 'error'
  | null;

export type ErrorCategory =
  | 'auth'
  | 'quota'
  | 'timeout'
  | 'not-found'
  | 'network'
  | 'other';

export interface ModelAttemptError {
  provider: 'Gemini' | 'OpenRouter' | 'Groq';
  model: string;
  status?: number;
  category: ErrorCategory;
  summaryHe: string;
  rawError: string;
}

export type IntimateBoldness = 1 | 2 | 3;

export type IntimateAngle =
  | 'buildup'
  | 'bedtime'
  | 'lead'
  | 'emotional'
  | 'tease'
  | 'touch';

export type IntimateTiming =
  | 'midday'
  | 'heading-home'
  | 'tonight'
  | 'motzash';

export type IntimateLength = 'teaser' | 'full';

export type LocationStatus =
  | 'none'
  | 'to-base'
  | 'at-base'
  | 'leaving-base'
  | 'heading-home'
  | 'at-home';

export interface LocationOption {
  id: Exclude<LocationStatus, 'none'>;
  label: string;
  emoji: string;
  hoursHint: string;
}

export const LOCATION_OPTIONS: LocationOption[] = [
  { id: 'to-base', label: 'בדרך לבסיס', emoji: '🚗', hoursHint: '07:30–09:30' },
  { id: 'at-base', label: 'בבסיס', emoji: '📍', hoursHint: '09:30–17:30' },
  { id: 'leaving-base', label: 'עוד מעט יוצא מהבסיס', emoji: '⏳', hoursHint: '17:30–18:30' },
  { id: 'heading-home', label: 'בדרך הביתה', emoji: '🏠', hoursHint: '18:30–19:45' },
  { id: 'at-home', label: 'בבית', emoji: '🛋️', hoursHint: 'בערב / סופ״ש' },
];

/**
 * Smart default location based on Israel time (Sun–Thu, base hours 09:30–18:30).
 * Returns 'at-home' outside base/commute hours or on Fri/Shabbat.
 */
export function getSmartDefaultLocation(now = new Date()): LocationStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  if (weekday === 'Fri' || weekday === 'Sat') return 'at-home';

  const totalMinutes = hour * 60 + minute;
  if (totalMinutes >= 7 * 60 + 30 && totalMinutes < 9 * 60 + 30) {
    return 'to-base';
  }
  if (totalMinutes >= 9 * 60 + 30 && totalMinutes < 17 * 60 + 30) {
    return 'at-base';
  }
  if (totalMinutes >= 17 * 60 + 30 && totalMinutes < 18 * 60 + 30) {
    return 'leaving-base';
  }
  if (totalMinutes >= 18 * 60 + 30 && totalMinutes <= 19 * 60 + 45) {
    return 'heading-home';
  }
  return 'at-home';
}

export type IntimatePace = 'quick' | 'slow' | 'spontaneous';

export interface IntimateOptions {
  pace: IntimatePace;
  boldness: IntimateBoldness;
  angle: IntimateAngle;
  timing: IntimateTiming;
  length: IntimateLength;
}

export interface SentMessage {
  id: string;
  text: string;
  mode: MessageMode;
  vibe: VibeType;
  timestamp: number;
  source: MessageSource;
  status?: 'sent' | 'generated';
  modelUsed?: string;
  personalNote?: string;
}

export interface UserSettings {
  geminiApiKey: string;
  openRouterApiKey: string;
  groqApiKey: string;
  geminiModel: GeminiModelChoice;
  talyaPhone: string;
  personalContext: string;
  writingStyle: string;
}

export interface DraftState {
  mode: MessageMode;
  vibe: VibeType;
  personalNote: string;
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
  errorDetail?: string;
  providerErrors?: ModelAttemptError[];
  updatedAt: number;
}

export interface FallbackItem {
  id: string;
  mode: MessageMode;
  vibe: VibeType;
  text: string;
}

export interface VibeOption {
  id: VibeType;
  label: string;
  shortLabel: string;
  emoji: string;
}

export interface ModelOption {
  id: GeminiModelChoice;
  label: string;
  description: string;
  tier: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'auto',
    label: 'אוטומטי — הכי חזק שזמין למפתח שלך',
    description: 'סורק אוטומטית את המפתח מול גוגל ובוחר את המודל החזק ביותר שפתוח אצלך (כולל Gemini Helium)',
    tier: 'מומלץ',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    description: 'המודל החדש ביותר של גוגל (דצמ׳ 2026) — מהיר, חכם וחסכוני במיוחד',
    tier: 'חדש! חינמי + בתשלום',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'מודל Gemini 4 חזק שזמין גם בחינמי',
    tier: 'חינמי + בתשלום',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'מהיר ואמין עם מכסה נדיבה',
    tier: 'חינמי + בתשלום',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'המהיר והקליל ביותר — מעולה למכסה חינמית גבוהה',
    tier: 'חינמי + בתשלום',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'חזק מאוד ומהיר במיוחד לכתיבה איכותית',
    tier: 'API בתשלום',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    description: 'המודל החזק והעמוק ביותר של גוגל',
    tier: 'API בתשלום',
  },
];

export function formatModelDisplayName(modelId?: string): string {
  if (!modelId) return 'AI';

  if (modelId.startsWith('openrouter:')) {
    const slug = modelId.replace('openrouter:', '').replace(/:free$/, '');
    const short = slug.split('/').pop() || slug;
    if (/gemma-4/i.test(short)) return `OpenRouter • Gemma 4`;
    if (/glm-5/i.test(short)) return `OpenRouter • GLM 5`;
    if (/nemotron/i.test(short)) return `OpenRouter • Nemotron`;
    if (/deepseek/i.test(short)) return `OpenRouter • DeepSeek`;
    if (/qwen/i.test(short)) return `OpenRouter • Qwen`;
    if (/llama/i.test(short)) return `OpenRouter • Llama`;
    if (/mistral/i.test(short)) return `OpenRouter • Mistral`;
    if (/gemini/i.test(short)) return `OpenRouter • Gemini`;
    if (short === 'free') return `OpenRouter • Free Auto`;
    return `OpenRouter • ${short}`;
  }

  if (modelId.startsWith('groq:')) {
    const slug = modelId.replace('groq:', '');
    const short = slug.split('/').pop() || slug;
    if (/gpt-oss-120b/i.test(short)) return `Groq • GPT-OSS 120B`;
    if (/gpt-oss-20b/i.test(short)) return `Groq • GPT-OSS 20B`;
    if (/kimi/i.test(short)) return `Groq • Kimi K2`;
    if (/qwen/i.test(short)) return `Groq • Qwen`;
    if (/llama-4/i.test(short)) return `Groq • Llama 4`;
    if (/llama-3\.3-70b/i.test(short)) return `Groq • Llama 3.3 70B`;
    if (/deepseek/i.test(short)) return `Groq • DeepSeek`;
    return `Groq • ${short}`;
  }

  const clean = modelId.replace(/^models\//, '');
  const map: Record<string, string> = {
    'gemini-helium': 'Gemini Helium',
    'gemini-4-carbon': 'Gemini 4 Carbon',
    'gemini-4-neon': 'Gemini 4 Neon',
    'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
    'gemini-3.8-flash': 'Gemini 3.8 Flash',
    'gemini-3.6-flash': 'Gemini 3.6 Flash',
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
    'gemini-3.1-pro-preview': 'Gemini 3.1 Pro',
    'gemini-3-pro-preview': 'Gemini 3 Pro',
    'gemini-3-flash-preview': 'Gemini 3 Flash',
  };
  return map[clean] || clean;
}

export const VIBE_OPTIONS: VibeOption[] = [
  { id: 'romantic', label: 'רומנטי', shortLabel: 'רומנטי', emoji: '🍷' },
  { id: 'edgy', label: 'רומנטי עם עוקץ', shortLabel: 'עם עוקץ', emoji: '🔥' },
  { id: 'intimate', label: 'סקסי ורומנטי', shortLabel: 'סקסי רומנטי', emoji: '🌹' },
  { id: 'custom', label: 'חופשי', shortLabel: 'חופשי', emoji: '✏️' },
  { id: 'playful', label: 'מצחיק / קליל', shortLabel: 'קליל', emoji: '✨' },
  { id: 'appreciation', label: 'הערכה על היומיום', shortLabel: 'הערכה', emoji: '🌿' },
  { id: 'missing', label: 'געגוע', shortLabel: 'געגוע', emoji: '🌙' },
];

export const MODE_LABELS: Record<MessageMode, { title: string; subtitle: string }> = {
  letter: {
    title: 'מכתב יומי',
    subtitle: '100–150 מילים • מרגש ואישי',
  },
  pulse: {
    title: 'הודעה קצרה',
    subtitle: '1–2 משפטים • מתוק וקליל',
  },
};
