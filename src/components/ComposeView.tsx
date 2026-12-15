import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Edit3,
  Heart,
  History,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import {
  formatModelDisplayName,
  MODE_LABELS,
  VIBE_OPTIONS,
  type FallbackReason,
  type LocationStatus,
  type MessageMode,
  type MessageSource,
  type VibeType,
} from '../types';
import { LocationSelector } from './LocationSelector';

interface ComposeViewProps {
  mode: MessageMode;
  vibe: VibeType;
  location: LocationStatus;
  smartLocation: LocationStatus;
  personalNote: string;
  recentNotes: string[];
  text: string;
  source: MessageSource;
  modelUsed?: string;
  fallbackReason: FallbackReason;
  errorDetail?: string;
  needsGeneration: boolean;
  isGenerating: boolean;
  expectedModelLabel: string;
  generatingStatus: string | null;
  activeModelLabel: string | null;
  hasApiKey: boolean;
  copied: boolean;
  isLiked: boolean;
  onModeChange: (mode: MessageMode) => void;
  onVibeChange: (vibe: VibeType) => void;
  onLocationChange: (location: LocationStatus) => void;
  onPersonalNoteChange: (note: string) => void;
  onDeleteRecentNote: (note: string) => void;
  onTextChange: (text: string) => void;
  onGenerate: (forceRegenerate?: boolean) => void;
  onSendWhatsApp: () => void;
  onCopy: () => void;
  onToggleLike: () => void;
  onOpenSettings: () => void;
}

const QUICK_NOTES_BY_VIBE: Record<VibeType, string[]> = {
  romantic: [
    'סתם באמצע היום',
    'אחרי ערב כיפי יחד',
    'נזכרתי בך פתאום',
    'בא לי להזכיר לך כמה אני אוהב',
    'כשהסתכלתי עלייך הבוקר',
    'מחכה לערב השקט שלנו',
    'איזה כיף שהתחתנתי איתך',
    'עוד רגע חוזר הביתה אלייך',
  ],
  edgy: [
    'אין לך מושג מה את עושה לי',
    'את מסוכנת לי',
    'תתכונני כשאני חוזר',
    'לא מצליח להתרכז בגללך',
    'עדיין חושב על איך שנראית הבוקר',
    'חייבת לי חיבוק צמוד הערב',
    'אני עוד אסגור איתך חשבון בערב',
    'בא לי לקלקל לך את הריכוז',
  ],
  intimate: [
    'בא לי את הערב רק שנינו',
    'מחכה שכל הבית יירדם',
    'תשמרי לי כוח להלילה',
    'מתגעגע לקרבה שלנו',
    'אל תתכנני כלום להערב',
    'הערב הולכים לישון מוקדם',
    'רק רוצה לחבק אותך קרוב הלילה',
    'כל היום הראש שלי בערב שלנו',
  ],
  custom: [
    'תכתוב לה שהערב אני מפנק אותה',
    'תגיד לה שאני גאה בה על היום',
    'תתנצל על הבוקר בעדינות',
    'תזמין אותה ליציאה קטנה הערב',
    'תאחל לה בהצלחה במשהו חשוב',
    'תגיד לה שהאוכל שלה היה מושלם',
    'תספר לה שחשבתי עליה באמצע היום',
    'תרגיע אותה שהכל יסתדר',
  ],
  playful: [
    'סתם להפריע לך באמצע היום',
    'תזכורת מי בעלך',
    'קפה ועוגה עליי הערב',
    'צריך אישור להציק לך',
    'בדיקת דופק לאשתי היפה',
    'נכון שהתגעגעת לשטויות שלי',
    'אל תשכחי לחייך עכשיו',
    'שולח לך חיבוק מרחוק (בינתיים)',
  ],
  appreciation: [
    'היה לה יום עמוס',
    'תודה על כל מה שאת עושה בבית',
    'רואה כמה את מתאמצת',
    'גאה בך בטירוף',
    'מעריך את הסבלנות שלך',
    'בלעדייך הבית לא היה אותו דבר',
    'מחר יום חשוב לה',
    'תודה שאת תמיד שם בשבילי',
  ],
  missing: [
    'מתגעגע אלייך ממש היום',
    'סופר את השעות עד הבית',
    'הבית מרגיש ריק בלעדייך',
    'בא לי כבר לשמוע את הקול שלך',
    'עבר רק חצי יום וכבר חסרה לי',
    'מתגעגע לחיבוק שלך',
    'אחרי שבת / ערב טוב יחד',
    'רק רוצה כבר לחזור אלייך',
  ],
};

function countWords(str: string): number {
  const trimmed = str.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getSourceBadge(
  source: MessageSource,
  fallbackReason: FallbackReason,
  modelUsed?: string
) {
  if (source === 'edited') {
    return { label: 'נערך ידנית', tone: 'text-[#E7A5AE] bg-[#9E2A3B]/20' };
  }
  if (source === 'ai') {
    return {
      label: formatModelDisplayName(modelUsed),
      tone: 'text-[#F0C8B8] bg-[#9E2A3B]/25',
    };
  }
  if (fallbackReason === 'quota') {
    return { label: 'מכסת AI מלאה • מאגר מקומי', tone: 'text-amber-300/90 bg-amber-500/10' };
  }
  if (fallbackReason === 'offline') {
    return { label: 'אופליין • מאגר מקומי', tone: 'text-[#BEB3AB] bg-white/5' };
  }
  if (fallbackReason === 'error') {
    return { label: 'שגיאת API • מאגר מקומי', tone: 'text-rose-300/90 bg-rose-500/15' };
  }
  return { label: 'מאגר מקומי', tone: 'text-[#BEB3AB] bg-white/5' };
}

export const ComposeView: React.FC<ComposeViewProps> = ({
  mode,
  vibe,
  location,
  smartLocation,
  personalNote,
  recentNotes,
  text,
  source,
  modelUsed,
  fallbackReason,
  errorDetail,
  needsGeneration,
  isGenerating,
  expectedModelLabel,
  generatingStatus,
  activeModelLabel,
  hasApiKey,
  copied,
  isLiked,
  onModeChange,
  onVibeChange,
  onLocationChange,
  onPersonalNoteChange,
  onDeleteRecentNote,
  onTextChange,
  onGenerate,
  onSendWhatsApp,
  onCopy,
  onToggleLike,
  onOpenSettings,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [showNoteHistory, setShowNoteHistory] = useState(false);

  // Auto-resize inline message editor cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = mode === 'letter' ? 210 : 96;
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, [text, mode]);

  // Auto-resize personal situation/note editor cleanly
  useEffect(() => {
    const el = noteTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = vibe === 'custom' ? 104 : 76;
    const maxHeight = 220;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, minHeight), maxHeight)}px`;
  }, [personalNote, vibe]);

  const words = countWords(text);
  const badge = getSourceBadge(source, fallbackReason, modelUsed);

  return (
    <div className="flex flex-col gap-4 pb-6 animate-fade-up">
      {/* Mode Segmented Control */}
      <div
        role="tablist"
        aria-label="סוג הודעה"
        className="glass-card rounded-2xl p-1.5 grid grid-cols-2 gap-1.5"
      >
        {(['letter', 'pulse'] as MessageMode[]).map((itemMode) => {
          const active = mode === itemMode;
          return (
            <button
              key={itemMode}
              id={`mode-tab-${itemMode}`}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onModeChange(itemMode)}
              className={`relative rounded-xl px-3 py-2.5 text-center transition-all duration-200 active:scale-[0.98] ${
                active
                  ? 'bg-[#8E2336] text-[#F5EFEA] shadow-[0_6px_18px_-6px_rgba(142,35,54,0.8)]'
                  : 'text-[#BEB3AB] hover:text-[#F5EFEA] hover:bg-white/[0.03]'
              }`}
            >
              <div className="text-[15px] font-semibold leading-tight">
                {MODE_LABELS[itemMode].title}
              </div>
              <div
                className={`text-[11px] mt-0.5 leading-tight ${
                  active ? 'text-[#F5EFEA]/80' : 'text-[#7F7670]'
                }`}
              >
                {MODE_LABELS[itemMode].subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Horizontal Vibe Strip (Saves vertical space on iPhone) */}
      <section aria-label="אווירת ההודעה" className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-medium text-[#C1B5AE]">אווירה וסגנון</span>
          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[11px] text-[#E2B48C] hover:text-[#F7F1EB] transition-colors"
            >
              חבר AI בהגדרות ←
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {VIBE_OPTIONS.map((opt) => {
            const active = vibe === opt.id;
            return (
              <button
                key={opt.id}
                id={`vibe-btn-${opt.id}`}
                type="button"
                onClick={() => onVibeChange(opt.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all duration-200 active:scale-95 border ${
                  active
                    ? 'wine-gradient border-[#E2B48C]/40 text-[#FFF8F2] shadow-[0_6px_16px_-6px_rgba(142,31,55,0.85)]'
                    : 'bg-[#17131B]/80 border-[#E2B48C]/12 text-[#C1B5AE] hover:border-[#E2B48C]/25 hover:text-[#F7F1EB]'
                }`}
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  {opt.emoji}
                </span>
                <span>{opt.id === 'edgy' ? 'רומנטי עם עוקץ' : opt.label}</span>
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

      {/* Personal Situation / Context Card */}
      <section
        aria-label="הקשר אישי להיום"
        className={`glass-card rounded-2xl p-3.5 flex flex-col gap-2.5 transition-colors ${
          vibe === 'custom' ? 'border-[#E2B48C]/40' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="personal-note-input"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8C9A0]"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#E2B48C]" />
            <span>
              {vibe === 'custom' ? 'מה תרצה שאכתוב לה?' : 'תיאור המצב / הערה לשילוב'}
            </span>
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
                <span>מצבים אחרונים ({recentNotes.length})</span>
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
                aria-label="נקה הערה אישית"
                onClick={() => onPersonalNoteChange('')}
                className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] text-[#9A8F88] hover:text-[#F5EFEA] hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-3 h-3" />
                <span>נקה</span>
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <textarea
            id="personal-note-input"
            ref={noteTextareaRef}
            value={personalNote}
            onChange={(e) => onPersonalNoteChange(e.target.value)}
            placeholder={
              vibe === 'custom'
                ? 'תאר בחופשיות מה קרה או מה אתה רוצה להגיד לה — ה-AI ינסח את זה בשבילך בטבעיות...'
                : 'תאר מה קורה היום, מה עבר עליה, או משהו אישי שתרצה לשלב בהודעה (אופציונלי)...'
            }
            maxLength={1000}
            rows={vibe === 'custom' ? 3 : 2}
            className={`w-full resize-none overflow-y-auto rounded-xl bg-[#110D14]/75 border px-3.5 py-2.5 text-[15px] leading-relaxed text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/65 transition-colors ${
              vibe === 'custom' ? 'border-[#E2B48C]/35' : 'border-white/[0.08]'
            }`}
          />
          {personalNote.length > 0 && (
            <div className="flex justify-end px-1 pt-0.5 text-[10px] text-[#7F7670] tabular-nums">
              {personalNote.length} / 1000
            </div>
          )}
        </div>

        {/* Collapsible Recent Situations History */}
        {showNoteHistory && recentNotes.length > 0 && (
          <div className="rounded-xl bg-[#110D14]/85 border border-[#E2B48C]/15 p-2 flex flex-col gap-1.5 max-h-52 overflow-y-auto">
            <div className="px-1.5 pt-0.5 text-[11px] font-medium text-[#9A8F88]">
              לחץ על מצב כדי לטעון אותו לתיבה:
            </div>
            {recentNotes.map((savedNote) => {
              const isSelected = personalNote.trim() === savedNote.trim();
              return (
                <div
                  key={savedNote}
                  className={`flex items-start gap-1.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-[#8E2336]/30 border-[#C7475D]/50'
                      : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]'
                  }`}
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
                    aria-label="מחק מצב מההיסטוריה"
                    onClick={() => onDeleteRecentNote(savedNote)}
                    className="shrink-0 p-2 text-[#7F7670] hover:text-rose-400 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Starter Chips (tailored per vibe) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(QUICK_NOTES_BY_VIBE[vibe] || QUICK_NOTES_BY_VIBE.romantic).map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onPersonalNoteChange(personalNote === chip ? '' : chip)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] transition-all active:scale-95 border ${
                personalNote === chip
                  ? 'bg-[#9E2A3B]/30 border-[#C7475D]/50 text-[#F5EFEA]'
                  : 'bg-white/[0.03] border-white/[0.06] text-[#9A8F88] hover:text-[#F5EFEA]'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>
      </section>

      {/* Main Message Card (Editable Inline) */}
      <section aria-label="תוכן ההודעה" className="glass-card rounded-3xl p-4 sm:p-5 flex flex-col gap-3">
        {/* Card Header Bar */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            {isGenerating ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-[#F0C8B8] bg-[#9E2A3B]/30 border border-[#C7475D]/35">
                <Sparkles className="w-3 h-3 shrink-0 animate-pulse" />
                <span>{activeModelLabel || expectedModelLabel}</span>
              </span>
            ) : needsGeneration ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-[#E7A5AE] bg-[#9E2A3B]/20 border border-[#C7475D]/30">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>יכתוב עם: {expectedModelLabel}</span>
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate ${badge.tone}`}
              >
                {fallbackReason === 'offline' ? (
                  <WifiOff className="w-3 h-3 shrink-0" />
                ) : source === 'ai' ? (
                  <Sparkles className="w-3 h-3 shrink-0" />
                ) : (
                  <Heart className="w-3 h-3 shrink-0" />
                )}
                <span>{badge.label}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] text-[#7F7670] tabular-nums ml-1">
              {words} {words === 1 ? 'מילה' : 'מילים'}
            </span>
            <button
              id="like-example-btn"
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
              id="copy-message-btn"
              type="button"
              onClick={onCopy}
              disabled={!text.trim() || isGenerating}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#BEB3AB] hover:text-[#F5EFEA] hover:bg-white/[0.06] transition-all active:scale-95 disabled:opacity-40"
              title="העתק טקסט"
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

        {/* Optional API Error Diagnostic */}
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

        {/* Message Body / Loading Skeleton */}
        {isGenerating ? (
          <div className="py-3 flex flex-col gap-3" aria-live="polite" aria-busy="true">
            <div className="h-4 w-28 rounded-full shimmer-bar" />
            <div className="h-4 w-full rounded-full shimmer-bar" />
            <div className="h-4 w-[92%] rounded-full shimmer-bar" />
            {mode === 'letter' && (
              <>
                <div className="h-4 w-[84%] rounded-full shimmer-bar" />
                <div className="h-2" />
                <div className="h-4 w-full rounded-full shimmer-bar" />
                <div className="h-4 w-[88%] rounded-full shimmer-bar" />
                <div className="h-4 w-[65%] rounded-full shimmer-bar" />
              </>
            )}
            <p className="text-xs text-[#E7A5AE]/90 pt-1">
              {generatingStatus || `כותב עם ${expectedModelLabel}...`}
            </p>
          </div>
        ) : (
          <div className="relative">
            <textarea
              id="message-editor"
              ref={textareaRef}
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              placeholder="לחץ על 'נסח מחדש' כדי ליצור הודעה לטליה, או כתוב כאן ישירות..."
              className={`w-full resize-none bg-transparent text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none leading-relaxed ${
                mode === 'letter'
                  ? 'font-editorial text-[19px] leading-[1.72]'
                  : 'text-[17px] leading-[1.65]'
              }`}
            />
            <div className="flex items-center justify-end gap-1 pt-1 text-[11px] text-[#7F7670]">
              <Edit3 className="w-3 h-3" />
              <span>ניתן לערוך את הטקסט ישירות לפני השליחה</span>
            </div>
          </div>
        )}
      </section>

      {/* Primary Thumb-Zone Action Bar */}
      <div className="grid grid-cols-5 gap-2.5 pt-1">
        <button
          id="regenerate-btn"
          type="button"
          onClick={() => onGenerate(true)}
          disabled={isGenerating}
          className={`col-span-2 flex items-center justify-center gap-2 rounded-2xl py-3.5 px-3 text-sm font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-60 ${
            needsGeneration
              ? 'bg-[#8E2336] hover:bg-[#A82D42] text-[#F5EFEA] shadow-[0_8px_22px_-6px_rgba(142,35,54,0.85)] border border-[#C7475D]/50'
              : 'bg-[#1A1E2A] hover:bg-[#222736] border border-white/[0.09] text-[#F5EFEA]'
          }`}
        >
          {needsGeneration && !isGenerating ? (
            <Sparkles className="w-4 h-4 shrink-0" />
          ) : (
            <RefreshCw className={`w-4 h-4 shrink-0 ${isGenerating ? 'animate-spin' : ''}`} />
          )}
          <span>
            {needsGeneration ? (mode === 'letter' ? 'כתוב מכתב' : 'כתוב הודעה') : 'נסח מחדש'}
          </span>
        </button>

        <button
          id="send-whatsapp-btn"
          type="button"
          onClick={onSendWhatsApp}
          disabled={isGenerating || !text.trim()}
          className="col-span-3 flex items-center justify-center gap-2.5 rounded-2xl py-3.5 px-4 bg-[#1E8E5A] hover:bg-[#22A065] text-white text-[15px] font-semibold shadow-[0_10px_24px_-8px_rgba(30,142,90,0.65)] transition-all duration-150 active:scale-[0.97] disabled:opacity-45"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 fill-current shrink-0"
            aria-hidden="true"
          >
            <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.391c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.828 14.078c-.25.703-1.438 1.344-2 1.422-.516.078-1.188.109-1.922-.125-.453-.141-1.031-.344-1.766-.656-3.109-1.344-5.141-4.5-5.297-4.703-.156-.203-1.266-1.688-1.266-3.219 0-1.531.797-2.281 1.078-2.594.281-.312.625-.391.828-.391.203 0 .422.016.609.016.188 0 .453-.078.703.531.266.625.891 2.172.969 2.328.078.156.125.344.031.547-.094.203-.156.344-.312.516-.156.172-.328.391-.469.531-.156.156-.328.328-.141.641.188.312.828 1.359 1.781 2.203 1.219 1.094 2.25 1.438 2.562 1.594.312.156.5.125.688-.078.188-.203.781-.922.984-1.234.203-.312.422-.266.703-.156.281.109 1.797.844 2.109 1 .312.156.516.234.594.359.078.125.078.734-.172 1.438z" />
          </svg>
          <span>שלח בוואטסאפ</span>
        </button>
      </div>
    </div>
  );
};
