export type MessageMode = 'letter' | 'pulse';

export type VibeType = 'romantic' | 'playful' | 'appreciation' | 'missing';

export type MessageSource = 'ai' | 'fallback' | 'edited';

export type GeminiModelChoice =
  | 'auto'
  | 'gemini-2.5-pro'
  | 'gemini-2.5-flash'
  | 'gemini-3.1-pro-preview'
  | 'gemini-3-flash-preview'
  | 'gemini-4-carbon'
  | 'gemini-4-hydrogen';

export type FallbackReason =
  | 'no-key'
  | 'offline'
  | 'quota'
  | 'error'
  | null;

export interface SentMessage {
  id: string;
  text: string;
  mode: MessageMode;
  vibe: VibeType;
  timestamp: number;
  source: MessageSource;
  modelUsed?: string;
  personalNote?: string;
}

export interface UserSettings {
  geminiApiKey: string;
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
    description: 'סורק את המפתח שלך מול גוגל ובוחר אוטומטית את המודל החזק ביותר שפעיל אצלך',
    tier: 'מומלץ',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro',
    description: 'מודל פרו מתקדם לכתיבה עמוקה ואותנטית',
    tier: 'Pro',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    description: 'מודל פרו איכותי מאוד בעברית',
    tier: 'Pro',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    description: 'מהיר וחזק עם מכסה נדיבה',
    tier: 'Flash',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    description: 'מהיר, יציב וזמין בכל מפתח חינמי',
    tier: 'חינמי',
  },
];

export function formatModelDisplayName(modelId?: string): string {
  if (!modelId) return 'Gemini AI';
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
