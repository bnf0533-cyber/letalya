import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Edit3,
  Flame,
  Heart,
  History,
  MessageSquareText,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import {
  formatModelDisplayName,
  type FallbackReason,
  type IntimateAngle,
  type IntimateBoldness,
  type IntimateLength,
  type IntimateOptions,
  type IntimatePace,
  type IntimateTiming,
  type LocationStatus,
  type MessageSource,
  type SentMessage,
} from '../types';
import { LocationSelector } from './LocationSelector';

export interface IntimateDraftState {
  options: IntimateOptions;
  personalNote: string;
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
  errorDetail?: string;
}

interface IntimateViewProps {
  draft: IntimateDraftState;
  location: LocationStatus;
  smartLocation: LocationStatus;
  history: SentMessage[];
  recentNotes: string[];
  needsGeneration: boolean;
  isGenerating: boolean;
  expectedModelLabel: string;
  generatingStatus: string | null;
  activeModelLabel: string | null;
  hasApiKey: boolean;
  copied: boolean;
  isLiked: boolean;
  onOptionsChange: (next: IntimateOptions) => void;
  onLocationChange: (location: LocationStatus) => void;
  onPersonalNoteChange: (note: string) => void;
  onDeleteRecentNote: (note: string) => void;
  onTextChange: (text: string) => void;
  onGenerate: (overrideOptions?: IntimateOptions) => void;
  onSendWhatsApp: () => void;
  onSendQuickTeaser: (text: string) => void;
  onCopy: () => void;
  onToggleLike: () => void;
  onOpenSettings: () => void;
}

const PACE_MODES: Array<{
  id: IntimatePace;
  emoji: string;
  label: string;
  desc: string;
}> = [
  {
    id: 'quick',
    emoji: '⚡',
    label: 'קצר וקולע',
    desc: 'רגע מהיר, סוחף וממוקד — כשאין הרבה זמן אבל יש המון רצון',
  },
  {
    id: 'slow',
    emoji: '🕯️',
    label: 'ארוך ומפנק',
    desc: 'בלי למהר — בנייה איטית, קרבה, פינוק ומשחק מקדים',
  },
  {
    id: 'spontaneous',
    emoji: '💫',
    label: 'זריז וספונטני',
    desc: 'כשבוער לי לרגע קרוב ואני רק צריך שתזרמי איתי — בחום ובהערכה',
  },
];

const BOLDNESS_LEVELS: Array<{
  level: IntimateBoldness;
  emoji: string;
  label: string;
  desc: string;
}> = [
  {
    level: 1,
    emoji: '🕯️',
    label: 'רמז עדין',
    desc: 'רך, מרומז ומסקרן — בונה ציפייה בשקט ובאלגנטיות',
  },
  {
    level: 2,
    emoji: '🌹',
    label: 'מזמין ומגנטי',
    desc: 'חם, סקסי ורומנטי עם ביטחון עצמי — בלי שמץ של נואשות',
  },
  {
    level: 3,
    emoji: '🔥',
    label: 'נועז וישיר',
    desc: 'תשוקה ישירה ומסחררת שמציתה את הדמיון — עדיין בקלאס ובכבוד',
  },
];

const ANGLE_OPTIONS: Array<{ id: IntimateAngle; emoji: string; label: string }> = [
  { id: 'buildup', emoji: '⏳', label: 'בניית מתח' },
  { id: 'bedtime', emoji: '🌙', label: 'לפני שינה' },
  { id: 'lead', emoji: '👑', label: 'הובלה וביטחון' },
  { id: 'emotional', emoji: '🍷', label: 'רומנטי ורגשי' },
  { id: 'tease', emoji: '😏', label: 'טיזר עם קריצה' },
  { id: 'touch', emoji: '🤍', label: 'געגוע למגע' },
];

const TIMING_OPTIONS: Array<{ id: IntimateTiming; label: string }> = [
  { id: 'midday', label: 'אמצע היום' },
  { id: 'heading-home', label: 'בדרך הביתה' },
  { id: 'tonight', label: 'הערב / הלילה' },
  { id: 'motzash', label: 'מוצ״ש / סופ״ש' },
];

const INTIMATE_QUICK_NOTES = [
  'נראית מדהים הבוקר ולא יוצאת לי מהראש',
  'מחכה שכל הבית יירדם ונהיה רק שנינו',
  'הערב אני מפנק אותך, אל תתכנני כלום',
  'אחרי שבוע עמוס מגיע לנו ערב שקט וצמוד',
  'הערב הולכים לישון מוקדם',
  'תשמרי לי כוח להלילה',
  'בא לי לסגור את הדלת על כל העולם איתך',
  'מתגעגע לחיבוק צמוד ולקרבה שלך',
];

const QUICK_TEASERS: Array<{ id: string; boldness: IntimateBoldness; text: string }> = [
  {
    id: 'it-1',
    boldness: 1,
    text: 'רק מעדכן אותך שהערב שלי כבר תפוס — אני בונה על זמן שקט רק של שנינו.',
  },
  {
    id: 'it-2',
    boldness: 1,
    text: 'איך שיצאתי הבוקר כבר חיכיתי לרגע שנחזור להיות לבד בערב.',
  },
  {
    id: 'it-3',
    boldness: 1,
    text: 'אשתי, אל תקבעי לעצמך כלום להערב אחרי שהבית נרגע. אני לוקח פיקוד.',
  },
  {
    id: 'it-4',
    boldness: 2,
    text: 'טליה, רק תזכורת קטנה שהערב אנחנו סוגרים את הדלת על כל העולם ונעלמים ביחד.',
  },
  {
    id: 'it-5',
    boldness: 2,
    text: 'כל היום הראש שלי חוזר לאיך שנראית הבוקר. תשמרי לי כוח להלילה.',
  },
  {
    id: 'it-6',
    boldness: 2,
    text: 'הערב הולכים לישון מוקדם, ואני לא מתכוון לשינה.',
  },
  {
    id: 'it-7',
    boldness: 2,
    text: 'בא לי כבר להרגיש אותך קרוב אליי הלילה, בלי טלפונים ובלי שום רעש מסביב.',
  },
  {
    id: 'it-8',
    boldness: 2,
    text: 'רק שתדעי שהיום את מוציאה אותי מריכוז מרחוק. חכי שאגיע הביתה.',
  },
  {
    id: 'it-9',
    boldness: 3,
    text: 'טליה שלי, הלילה את רק שלי. תתכונני לערב שלא תרצי שייגמר.',
  },
  {
    id: 'it-10',
    boldness: 3,
    text: 'מתגעגע לריח שלך, לקרבה שלך ולשקט שלנו בחדר. סופר את השעות עד שנהיה לבד.',
  },
  {
    id: 'it-11',
    boldness: 3,
    text: 'אין לך מושג כמה אני רוצה אותך הערב. רק שנעבור את היום הזה ונסגור את הדלת.',
  },
  {
    id: 'it-12',
    boldness: 3,
    text: 'הלילה אני לא מוותר לך — תגיעי למיטה מוכנה לחיבוק שלא נגמר מהר.',
  },
];

function countWords(str: string): number {
  const trimmed = str.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function normalizeText(str: string): string {
  return str.trim().replace(/\s+/g, ' ');
}

export const IntimateView: React.FC<IntimateViewProps> = ({
  draft,
  location,
  smartLocation,
  history,
  recentNotes,
  needsGeneration,
  isGenerating,
  expectedModelLabel,
  generatingStatus,
  activeModelLabel,
  hasApiKey,
  copied,
  isLiked,
  onOptionsChange,
  onLocationChange,
  onPersonalNoteChange,
  onDeleteRecentNote,
  onTextChange,
  onGenerate,
  onSendWhatsApp,
  onSendQuickTeaser,
  onCopy,
  onToggleLike,
  onOpenSettings,
}) => {
  const { options, personalNote, text, source, modelUsed, fallbackReason, errorDetail } = draft;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [showNoteHistory, setShowNoteHistory] = useState(false);
  const [showTeasersBank, setShowTeasersBank] = useState(false);

  // Auto-resize message editor
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = options.length === 'full' ? 148 : 92;
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, [text, options.length]);

  // Auto-resize personal situation box
  useEffect(() => {
    const el = noteTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 80), 210)}px`;
  }, [personalNote]);

  const sentSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of history) {
      if (item.status === 'generated') continue;
      set.add(normalizeText(item.text));
    }
    return set;
  }, [history]);

  const activePaceInfo =
    PACE_MODES.find((p) => p.id === options.pace) || PACE_MODES[1];

  const activeBoldnessInfo =
    BOLDNESS_LEVELS.find((b) => b.level === options.boldness) || BOLDNESS_LEVELS[1];

  const words = countWords(text);

  const updateOption = <K extends keyof IntimateOptions>(key: K, value: IntimateOptions[K]) => {
    onOptionsChange({ ...options, [key]: value });
  };

  const handleQuickRefine = (patch: Partial<IntimateOptions>) => {
    const nextOptions: IntimateOptions = { ...options, ...patch };
    onOptionsChange(nextOptions);
    onGenerate(nextOptions);
  };

  return (
    <div className="flex flex-col gap-4 pb-6 animate-fade-up">
      {/* Candlelit Luxury Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-[#E2B48C]/25 bg-gradient-to-br from-[#2B101B]/95 via-[#1B0E17]/95 to-[#120A12]/95 p-4 shadow-[0_18px_40px_-18px_rgba(142,31,55,0.65)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -left-10 w-36 h-36 rounded-full bg-[#C7475D]/20 blur-2xl"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E2B48C] mb-1">
              <Flame className="w-3.5 h-3.5 text-[#E7A5AE]" />
              <span>מצב מיוחד • הערב שלנו</span>
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#FFF8F2] leading-tight">
              הזמנה רומנטית למיטה 🌹
            </h2>
            <p className="text-xs text-[#C1B5AE] mt-1 leading-relaxed">
              חם, מגנטי ובטוח בעצמו — בקלאס גבוה ובלי שמץ של נואשות.
            </p>
          </div>
          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 rounded-full bg-[#8E2336]/60 border border-[#E2B48C]/35 px-3 py-1.5 text-[11px] font-medium text-[#FFF8F2]"
            >
              חבר AI ←
            </button>
          )}
        </div>
      </section>

      {/* 0. Pace / Encounter Mode Selector */}
      <section aria-label="סוג המפגש" className="glass-card rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#E8C9A0]">סוג המפגש</span>
          <span className="text-[11px] text-[#E7A5AE] font-medium">
            {activePaceInfo.emoji} {activePaceInfo.label}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {PACE_MODES.map((modeItem) => {
            const active = options.pace === modeItem.id;
            return (
              <button
                key={modeItem.id}
                type="button"
                onClick={() => updateOption('pace', modeItem.id)}
                className={`rounded-xl py-2.5 px-2 text-center transition-all duration-200 active:scale-95 border ${
                  active
                    ? 'wine-gradient border-[#E2B48C]/45 text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(142,31,55,0.85)]'
                    : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
                }`}
              >
                <div className="text-base leading-none mb-1">{modeItem.emoji}</div>
                <div className="text-xs font-semibold leading-tight">{modeItem.label}</div>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#9A8F88] leading-snug px-0.5">
          {activePaceInfo.desc}
        </p>
      </section>

      {/* 1. Boldness / Heat Level Selector */}
      <section aria-label="רמת נועזות" className="glass-card rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#E8C9A0]">רמת הנועזות</span>
          <span className="text-[11px] text-[#E7A5AE] font-medium">
            {activeBoldnessInfo.emoji} {activeBoldnessInfo.label}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {BOLDNESS_LEVELS.map((item) => {
            const active = options.boldness === item.level;
            return (
              <button
                key={item.level}
                type="button"
                onClick={() => updateOption('boldness', item.level)}
                className={`rounded-xl py-2.5 px-2 text-center transition-all duration-200 active:scale-95 border ${
                  active
                    ? 'wine-gradient border-[#E2B48C]/45 text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(142,31,55,0.85)]'
                    : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
                }`}
              >
                <div className="text-base leading-none mb-1">{item.emoji}</div>
                <div className="text-xs font-semibold leading-tight">{item.label}</div>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#9A8F88] leading-snug px-0.5">
          {activeBoldnessInfo.desc}
        </p>
      </section>

      {/* 2. Angle & Timing & Length Controls */}
      <section aria-label="סגנון ותזמון" className="glass-card rounded-2xl p-3.5 flex flex-col gap-3">
        {/* Invitation Angle */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-[#E8C9A0]">סגנון ההזמנה</span>
          <div className="grid grid-cols-3 gap-1.5">
            {ANGLE_OPTIONS.map((angle) => {
              const active = options.angle === angle.id;
              return (
                <button
                  key={angle.id}
                  type="button"
                  onClick={() => updateOption('angle', angle.id)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[12px] font-medium transition-all active:scale-95 border ${
                    active
                      ? 'bg-[#8E2336]/80 border-[#E2B48C]/40 text-[#FFF8F2]'
                      : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
                  }`}
                >
                  <span aria-hidden="true">{angle.emoji}</span>
                  <span className="truncate">{angle.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Timing */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-[#9A8F88]">מתי אתה שולח את זה?</span>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {TIMING_OPTIONS.map((t) => {
              const active = options.timing === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateOption('timing', t.id)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium transition-all active:scale-95 border ${
                    active
                      ? 'bg-[#9E2A3B]/45 border-[#E2B48C]/40 text-[#FFF8F2]'
                      : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Length */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          {(
            [
              { id: 'full', label: '💌 הזמנה מלאה', sub: '85–135 מילים • עשיר ומפתה' },
              { id: 'teaser', label: '⚡ טיזר קצר וחד', sub: '2–3 משפטים' },
            ] as Array<{ id: IntimateLength; label: string; sub: string }>
          ).map((len) => {
            const active = options.length === len.id;
            return (
              <button
                key={len.id}
                type="button"
                onClick={() => updateOption('length', len.id)}
                className={`rounded-xl px-3 py-2 text-center transition-all active:scale-[0.98] border ${
                  active
                    ? 'bg-[#8E2336]/75 border-[#E2B48C]/40 text-[#FFF8F2]'
                    : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
                }`}
              >
                <div className="text-xs font-semibold">{len.label}</div>
                <div className="text-[10px] opacity-75 mt-0.5">{len.sub}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Smart Current Location Strip */}
      <LocationSelector
        location={location}
        smartSuggested={smartLocation}
        onChange={onLocationChange}
      />

      {/* 3. Prompt / Situation Box + Recent Notes + Quick Chips */}
      <section aria-label="תיאור המצב להזמנה" className="glass-card rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="intimate-note-input"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8C9A0]"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#E2B48C]" />
            <span>תאר את המצב / מה תרצה לשלב</span>
          </label>

          <div className="flex items-center gap-1.5">
            {recentNotes.length > 0 && (
              <button
                type="button"
                onClick={() => setShowNoteHistory((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all active:scale-95 border ${
                  showNoteHistory
                    ? 'bg-[#8E2336]/75 border-[#E2B48C]/40 text-[#FFF8F2]'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#C1B5AE] hover:text-[#F5EFEA]'
                }`}
              >
                <History className="w-3 h-3" />
                <span>אחרונים ({recentNotes.length})</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-200 ${
                    showNoteHistory ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
            {personalNote.trim() && (
              <button
                type="button"
                onClick={() => onPersonalNoteChange('')}
                className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] text-[#9A8F88] hover:text-[#F5EFEA] hover:bg-white/[0.06]"
              >
                <X className="w-3 h-3" />
                <span>נקה</span>
              </button>
            )}
          </div>
        </div>

        <textarea
          id="intimate-note-input"
          ref={noteTextareaRef}
          value={personalNote}
          onChange={(e) => onPersonalNoteChange(e.target.value)}
          placeholder='למשל: "איך שנראתה הבוקר", "אחרי שבוע לחוץ רוצה לפנק אותה בערב שקט", "להזמין אותה למיטה מוקדם היום"...'
          maxLength={1000}
          rows={2}
          className="w-full resize-none overflow-y-auto rounded-xl bg-[#110D14]/75 border border-white/[0.08] px-3.5 py-2.5 text-[15px] leading-relaxed text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#E2B48C]/50 transition-colors"
        />

        {showNoteHistory && recentNotes.length > 0 && (
          <div className="rounded-xl bg-[#110D14]/85 border border-[#E2B48C]/15 p-2 flex flex-col gap-1.5 max-h-48 overflow-y-auto">
            {recentNotes.map((savedNote) => (
              <div
                key={savedNote}
                className="flex items-start gap-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onPersonalNoteChange(savedNote);
                    setShowNoteHistory(false);
                  }}
                  className="flex-1 text-right px-2.5 py-2 text-xs leading-relaxed text-[#F5EFEA]/90 line-clamp-2"
                >
                  {savedNote}
                </button>
                <button
                  type="button"
                  aria-label="מחק מצב"
                  onClick={() => onDeleteRecentNote(savedNote)}
                  className="shrink-0 p-2 text-[#7F7670] hover:text-rose-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {INTIMATE_QUICK_NOTES.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onPersonalNoteChange(personalNote === chip ? '' : chip)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] transition-all active:scale-95 border ${
                personalNote === chip
                  ? 'bg-[#9E2A3B]/35 border-[#E2B48C]/45 text-[#FFF8F2]'
                  : 'bg-white/[0.03] border-white/[0.06] text-[#9A8F88] hover:text-[#F5EFEA]'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>
      </section>

      {/* 4. Generated Invitation Card + Smart Refinements */}
      <section aria-label="ההזמנה שנוצרה" className="glass-card rounded-3xl p-4 sm:p-5 flex flex-col gap-3 border-[#E2B48C]/20">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            {isGenerating ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-[#F0C8B8] bg-[#9E2A3B]/30 border border-[#C7475D]/35">
                <Sparkles className="w-3 h-3 shrink-0 animate-pulse" />
                <span>{activeModelLabel || expectedModelLabel}</span>
              </span>
            ) : needsGeneration || !text.trim() ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-[#E7A5AE] bg-[#9E2A3B]/20 border border-[#C7475D]/30">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>יכתוב עם: {expectedModelLabel}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-[#F0C8B8] bg-[#9E2A3B]/25">
                {fallbackReason === 'offline' ? (
                  <WifiOff className="w-3 h-3 shrink-0" />
                ) : source === 'ai' ? (
                  <Sparkles className="w-3 h-3 shrink-0" />
                ) : (
                  <Heart className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {source === 'edited'
                    ? 'נערך ידנית'
                    : source === 'ai'
                    ? formatModelDisplayName(modelUsed)
                    : 'הצעה מוכנה'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] text-[#7F7670] tabular-nums ml-1">
              {words} {words === 1 ? 'מילה' : 'מילים'}
            </span>
            <button
              type="button"
              onClick={onToggleLike}
              disabled={!text.trim() || isGenerating}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-all active:scale-95 disabled:opacity-40 ${
                isLiked
                  ? 'text-amber-300 bg-amber-500/15'
                  : 'text-[#BEB3AB] hover:text-amber-300 hover:bg-white/[0.06]'
              }`}
              title="אהבתי — שמור כדוגמה ללמידת ה-AI"
            >
              <Star className={`w-3.5 h-3.5 ${isLiked ? 'fill-amber-300' : ''}`} />
              <span>{isLiked ? 'נלמד' : 'אהבתי'}</span>
            </button>
            <button
              type="button"
              onClick={onCopy}
              disabled={!text.trim() || isGenerating}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#BEB3AB] hover:text-[#F5EFEA] hover:bg-white/[0.06] transition-all active:scale-95 disabled:opacity-40"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">הועתק</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>העתק</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorDetail && !isGenerating && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-[11px] text-rose-200/90 flex items-center justify-between gap-2">
            <span>{errorDetail}</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 underline text-rose-200 hover:text-white"
            >
              בדוק בהגדרות
            </button>
          </div>
        )}

        {isGenerating ? (
          <div className="py-3 flex flex-col gap-3" aria-live="polite" aria-busy="true">
            <div className="h-4 w-32 rounded-full shimmer-bar" />
            <div className="h-4 w-full rounded-full shimmer-bar" />
            <div className="h-4 w-[86%] rounded-full shimmer-bar" />
            <p className="text-xs text-[#E7A5AE]/90 pt-1">
              {generatingStatus || `כותב הזמנה עם ${expectedModelLabel}...`}
            </p>
          </div>
        ) : (
          <div className="relative">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              placeholder='בחר רמת נועזות וסגנון ולחץ על "כתוב הזמנה" כדי לקבל הודעה מותאמת בדיוק לערב שלכם...'
              className={`w-full resize-none bg-transparent text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none leading-relaxed ${
                options.length === 'full'
                  ? 'font-editorial text-[18.5px] leading-[1.7]'
                  : 'text-[17px] leading-[1.65]'
              }`}
            />
            <div className="flex items-center justify-end gap-1 pt-1 text-[11px] text-[#7F7670]">
              <Edit3 className="w-3 h-3" />
              <span>ניתן לערוך ישירות לפני השליחה</span>
            </div>
          </div>
        )}

        {/* Smart 1-Tap Refinement Chips */}
        {!isGenerating && text.trim() && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-white/[0.06]">
            {options.boldness > 1 && (
              <button
                type="button"
                onClick={() =>
                  handleQuickRefine({
                    boldness: (options.boldness - 1) as IntimateBoldness,
                  })
                }
                className="shrink-0 rounded-full bg-white/[0.04] border border-white/[0.08] px-2.5 py-1 text-[11px] text-[#C1B5AE] hover:text-[#FFF8F2] active:scale-95 transition-all"
              >
                🕯️ עדין יותר
              </button>
            )}
            {options.boldness < 3 && (
              <button
                type="button"
                onClick={() =>
                  handleQuickRefine({
                    boldness: (options.boldness + 1) as IntimateBoldness,
                  })
                }
                className="shrink-0 rounded-full bg-[#8E2336]/35 border border-[#E2B48C]/30 px-2.5 py-1 text-[11px] text-[#F0C8B8] hover:text-[#FFF8F2] active:scale-95 transition-all"
              >
                🔥 נועז יותר
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleQuickRefine({
                  length: options.length === 'teaser' ? 'full' : 'teaser',
                })
              }
              className="shrink-0 rounded-full bg-white/[0.04] border border-white/[0.08] px-2.5 py-1 text-[11px] text-[#C1B5AE] hover:text-[#FFF8F2] active:scale-95 transition-all"
            >
              {options.length === 'teaser' ? '💌 מפורט יותר' : '⚡ קצר וחד יותר'}
            </button>
            <button
              type="button"
              onClick={() => onGenerate()}
              className="shrink-0 rounded-full bg-white/[0.04] border border-white/[0.08] px-2.5 py-1 text-[11px] text-[#C1B5AE] hover:text-[#FFF8F2] active:scale-95 transition-all"
            >
              🎲 ניסוח אחר
            </button>
          </div>
        )}
      </section>

      {/* Primary Thumb-Zone Action Bar */}
      <div className="grid grid-cols-5 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => onGenerate()}
          disabled={isGenerating}
          className={`col-span-2 flex items-center justify-center gap-2 rounded-2xl py-3.5 px-3 text-sm font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-60 ${
            needsGeneration || !text.trim()
              ? 'wine-gradient text-[#FFF8F2] shadow-[0_8px_22px_-6px_rgba(142,35,54,0.85)] border border-[#E2B48C]/40'
              : 'bg-[#1A1E2A] hover:bg-[#222736] border border-white/[0.09] text-[#F5EFEA]'
          }`}
        >
          {(needsGeneration || !text.trim()) && !isGenerating ? (
            <Sparkles className="w-4 h-4 shrink-0" />
          ) : (
            <RefreshCw className={`w-4 h-4 shrink-0 ${isGenerating ? 'animate-spin' : ''}`} />
          )}
          <span>{needsGeneration || !text.trim() ? 'כתוב הזמנה' : 'נסח מחדש'}</span>
        </button>

        <button
          type="button"
          onClick={onSendWhatsApp}
          disabled={isGenerating || !text.trim()}
          className="col-span-3 flex items-center justify-center gap-2.5 rounded-2xl py-3.5 px-4 bg-[#1E8E5A] hover:bg-[#22A065] text-white text-[15px] font-semibold shadow-[0_10px_24px_-8px_rgba(30,142,90,0.65)] transition-all duration-150 active:scale-[0.97] disabled:opacity-45"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
            <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.391c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.828 14.078c-.25.703-1.438 1.344-2 1.422-.516.078-1.188.109-1.922-.125-.453-.141-1.031-.344-1.766-.656-3.109-1.344-5.141-4.5-5.297-4.703-.156-.203-1.266-1.688-1.266-3.219 0-1.531.797-2.281 1.078-2.594.281-.312.625-.391.828-.391.203 0 .422.016.609.016.188 0 .453-.078.703.531.266.625.891 2.172.969 2.328.078.156.125.344.031.547-.094.203-.156.344-.312.516-.156.172-.328.391-.469.531-.156.156-.328.328-.141.641.188.312.828 1.359 1.781 2.203 1.219 1.094 2.25 1.438 2.562 1.594.312.156.5.125.688-.078.188-.203.781-.922.984-1.234.203-.312.422-.266.703-.156.281.109 1.797.844 2.109 1 .312.156.516.234.594.359.078.125.078.734-.172 1.438z" />
          </svg>
          <span>שלח בוואטסאפ</span>
        </button>
      </div>

      {/* 5. Ready-to-Send Quick Teasers Bank */}
      <section aria-label="טיזרים מוכנים לשליחה" className="glass-card rounded-2xl p-3.5 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => setShowTeasersBank((prev) => !prev)}
          className="flex items-center justify-between gap-2 w-full text-right"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm">✨</span>
            <div>
              <div className="text-xs font-semibold text-[#F5EFEA]">
                טיזרים מוכנים לשליחה מיידית ({QUICK_TEASERS.length})
              </div>
              <div className="text-[11px] text-[#9A8F88]">
                משפטים קלאסיים וממגנטים בלחיצה אחת — גם בלי AI
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#9A8F88] transition-transform duration-200 ${
              showTeasersBank ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showTeasersBank && (
          <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
            {QUICK_TEASERS.map((teaser) => {
              const alreadySent = sentSet.has(normalizeText(teaser.text));
              const levelEmoji =
                teaser.boldness === 1 ? '🕯️' : teaser.boldness === 2 ? '🌹' : '🔥';
              return (
                <div
                  key={teaser.id}
                  className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-[#F5EFEA]/95 leading-relaxed">{teaser.text}</p>
                    <span className="shrink-0 text-xs">{levelEmoji}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {alreadySent ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>כבר נשלח</span>
                      </span>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onTextChange(teaser.text);
                          window.scrollTo({ top: 380, behavior: 'smooth' });
                        }}
                        className="rounded-lg px-2.5 py-1 text-[11px] text-[#C1B5AE] hover:text-[#FFF8F2] hover:bg-white/[0.06] transition-colors"
                      >
                        טען לעריכה
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendQuickTeaser(teaser.text)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1E8E5A]/85 hover:bg-[#22A065] px-2.5 py-1 text-[11px] font-medium text-white active:scale-95 transition-all"
                      >
                        <Send className="w-3 h-3" />
                        <span>שלח</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
