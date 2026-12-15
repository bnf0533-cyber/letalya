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
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-4-hydrogen'
  | 'gemini-3.8-flash';

export type FallbackReason =
  | 'no-key'
  | 'offline'
  | 'quota'
  | 'error'
  | null;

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

export interface IntimateOptions {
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
    description: 'סורק אוטומטית את המפתח מול גוגל ובוחר את המודל החזק ביותר שפתוח אצלך',
    tier: 'מומלץ',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    description: 'המודל החזק והעמוק ביותר של גוגל',
    tier: 'API בתשלום',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'חזק מאוד ומהיר במיוחד לכתיבה איכותית',
    tier: 'API בתשלום',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'מודל Gemini 4 החזק ביותר שזמין גם בחינמי',
    tier: 'חינמי + בתשלום',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'מהיר וחסכוני עם מכסה נדיבה',
    tier: 'חינמי + בתשלום',
  },
];

export function formatModelDisplayName(modelId?: string): string {
  if (!modelId) return 'AI';

  if (modelId.startsWith('openrouter:')) {
    const slug = modelId.replace('openrouter:', '').replace(/:free$/, '');
    const short = slug.split('/').pop() || slug;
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
    if (/kimi/i.test(short)) return `Groq • Kimi K2`;
    if (/qwen/i.test(short)) return `Groq • Qwen`;
    if (/llama-4/i.test(short)) return `Groq • Llama 4`;
    if (/llama-3\.3-70b/i.test(short)) return `Groq • Llama 3.3 70B`;
    if (/deepseek/i.test(short)) return `Groq • DeepSeek`;
    return `Groq • ${short}`;
  }

  const clean = modelId.replace(/^models\//, '');
  const map: Record<string, string> = {
    'gemini-4-carbon': 'Gemini 4 Carbon',
    'gemini-4-neon': 'Gemini 4 Neon',
    'gemini-4-argon': 'Gemini 4 Argon',
    'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
    'gemini-3.8-flash': 'Gemini 3.8 Flash',
    'gemini-3.6-flash': 'Gemini 3.6 Flash',
    'gemini-3.1-pro-preview': 'Gemini 3.1 Pro',
    'gemini-3-pro-preview': 'Gemini 3 Pro',
    'gemini-3-flash-preview': 'Gemini 3 Flash',
    'gemini-2.5-pro': 'Gemini 2.5 Pro',
    'gemini-2.5-flash': 'Gemini 2.5 Flash',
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
