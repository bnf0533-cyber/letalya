import React, { useEffect, useRef } from 'react';
import {
  Check,
  Copy,
  Edit3,
  RefreshCw,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  formatModelDisplayName,
  MODE_LABELS,
  VIBE_OPTIONS,
  type FallbackReason,
  type MessageMode,
  type MessageSource,
  type VibeType,
} from '../types';

interface ComposeViewProps {
  mode: MessageMode;
  vibe: VibeType;
  personalNote: string;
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
  onModeChange: (mode: MessageMode) => void;
  onVibeChange: (vibe: VibeType) => void;
  onPersonalNoteChange: (note: string) => void;
  onTextChange: (text: string) => void;
  onGenerate: (forceRegenerate?: boolean) => void;
  onSendWhatsApp: () => void;
  onCopy: () => void;
  onOpenSettings: () => void;
}

const QUICK_NOTES = [
  'היה לה יום עמוס',
  'סתם באמצע היום',
  'אחרי ערב כיפי יחד',
  'מחר יום חשוב לה',
];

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
    return { label: 'נערך ידנית', tone: 'text-white/80 bg-[#2C2C2E]' };
  }
  if (source === 'ai') {
    return {
      label: formatModelDisplayName(modelUsed),
      tone: 'text-white bg-[#2C2C2E]',
    };
  }
  if (fallbackReason === 'quota') {
    return { label: 'מכסת AI מלאה • מאגר מקומי', tone: 'text-amber-400 bg-amber-500/15' };
  }
  if (fallbackReason === 'offline') {
    return { label: 'אופליין • מאגר מקומי', tone: 'text-[#8E8E93] bg-[#2C2C2E]' };
  }
  if (fallbackReason === 'error') {
    return { label: 'שגיאת API • מאגר מקומי', tone: 'text-red-400 bg-red-500/15' };
  }
  return { label: 'מאגר מקומי', tone: 'text-[#8E8E93] bg-[#2C2C2E]' };
}

export const ComposeView: React.FC<ComposeViewProps> = ({
  mode,
  vibe,
  personalNote,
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
  onModeChange,
  onVibeChange,
  onPersonalNoteChange,
  onTextChange,
  onGenerate,
  onSendWhatsApp,
  onCopy,
  onOpenSettings,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = mode === 'letter' ? 200 : 96;
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, [text, mode]);

  const words = countWords(text);
  const badge = getSourceBadge(source, fallbackReason, modelUsed);

  return (
    <div className="flex flex-col gap-3.5 pb-6 animate-fade-up">
      {/* Native iOS Segmented Control */}
      <div
        role="tablist"
        aria-label="סוג הודעה"
        className="rounded-xl bg-[#1C1C1E] p-1 grid grid-cols-2 gap-1"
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
              className={`rounded-[9px] py-2 px-3 text-center transition-all duration-150 active:scale-[0.98] ${
                active
                  ? 'bg-[#3A3A3C] text-white shadow-sm'
                  : 'text-[#8E8E93] hover:text-white'
              }`}
            >
              <div className="text-[14px] font-semibold leading-tight">
                {MODE_LABELS[itemMode].title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Native iOS Vibe Pill Strip */}
      <section aria-label="אווירת ההודעה" className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-medium text-[#8E8E93]">סגנון</span>
          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs text-[#0A84FF] hover:underline"
            >
              חבר AI בהגדרות
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {VIBE_OPTIONS.map((opt) => {
            const active = vibe === opt.id;
            return (
              <button
                key={opt.id}
                id={`vibe-btn-${opt.id}`}
                type="button"
                onClick={() => onVibeChange(opt.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all duration-150 active:scale-95 ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'bg-[#1C1C1E] text-[#EBEBF5]/80 hover:bg-[#2C2C2E]'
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

      {/* Native iOS Input for One-Time Context */}
      <section aria-label="הקשר אישי להיום" className="flex flex-col gap-2">
        <div className="relative">
          <input
            id="personal-note-input"
            type="text"
            value={personalNote}
            onChange={(e) => onPersonalNoteChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onGenerate(true);
              }
            }}
            placeholder='הערה חד-פעמית לשילוב (למשל: "היה לה יום עמוס")'
            maxLength={120}
            className="w-full rounded-xl bg-[#1C1C1E] px-3.5 py-2.5 pl-9 text-[14px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-white/25 transition-all"
          />
          {personalNote && (
            <button
              type="button"
              aria-label="נקה הערה אישית"
              onClick={() => onPersonalNoteChange('')}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8E8E93] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {QUICK_NOTES.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onPersonalNoteChange(personalNote === chip ? '' : chip)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] transition-all active:scale-95 ${
                personalNote === chip
                  ? 'bg-white text-black font-semibold'
                  : 'bg-[#1C1C1E] text-[#8E8E93] hover:text-white'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>
      </section>

      {/* Apple Notes-Style Message Card */}
      <section aria-label="תוכן ההודעה" className="ios-card rounded-2xl p-4 flex flex-col gap-3">
        {/* Card Header Bar */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2 min-w-0">
            {isGenerating ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-white bg-[#2C2C2E]">
                <Sparkles className="w-3 h-3 shrink-0 animate-pulse" />
                <span>{activeModelLabel || expectedModelLabel}</span>
              </span>
            ) : needsGeneration ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate text-white bg-[#2C2C2E]">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>יכתוב עם: {expectedModelLabel}</span>
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium truncate ${badge.tone}`}
              >
                {fallbackReason === 'offline' ? (
                  <WifiOff className="w-3 h-3 shrink-0" />
                ) : (
                  <Sparkles className="w-3 h-3 shrink-0" />
                )}
                <span>{badge.label}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[11px] text-[#636366] tabular-nums">
              {words} {words === 1 ? 'מילה' : 'מילים'}
            </span>
            <button
              id="copy-message-btn"
              type="button"
              onClick={onCopy}
              disabled={!text.trim() || isGenerating}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#8E8E93] hover:text-white hover:bg-[#2C2C2E] transition-all active:scale-95 disabled:opacity-40"
              title="העתק טקסט"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#30D158]" />
                  <span className="text-[#30D158]">הועתק</span>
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
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-3 py-2 text-[11px] text-red-300 flex items-center justify-between gap-2">
            <span>{errorDetail}</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 underline text-red-200 hover:text-white"
            >
              בדוק בהגדרות
            </button>
          </div>
        )}

        {/* Message Body / Loading Skeleton */}
        {isGenerating ? (
          <div className="py-3 flex flex-col gap-3" aria-live="polite" aria-busy="true">
            <div className="h-3.5 w-24 rounded-full shimmer-bar" />
            <div className="h-3.5 w-full rounded-full shimmer-bar" />
            <div className="h-3.5 w-[90%] rounded-full shimmer-bar" />
            {mode === 'letter' && (
              <>
                <div className="h-3.5 w-[82%] rounded-full shimmer-bar" />
                <div className="h-2" />
                <div className="h-3.5 w-full rounded-full shimmer-bar" />
                <div className="h-3.5 w-[86%] rounded-full shimmer-bar" />
                <div className="h-3.5 w-[60%] rounded-full shimmer-bar" />
              </>
            )}
            <p className="text-xs text-[#8E8E93] pt-1">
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
              placeholder="לחץ על 'כתוב' כדי ליצור הודעה, או כתוב כאן ישירות..."
              className="w-full resize-none bg-transparent text-white placeholder:text-[#636366] focus:outline-none text-[16.5px] leading-[1.68]"
            />
            <div className="flex items-center justify-end gap-1 pt-1 text-[11px] text-[#636366]">
              <Edit3 className="w-3 h-3" />
              <span>עריכה חופשית</span>
            </div>
          </div>
        )}
      </section>

      {/* Primary Thumb-Zone Action Row */}
      <div className="grid grid-cols-5 gap-2.5 pt-0.5">
        <button
          id="regenerate-btn"
          type="button"
          onClick={() => onGenerate(true)}
          disabled={isGenerating}
          className={`col-span-2 flex items-center justify-center gap-2 rounded-2xl py-3.5 px-3 text-[14px] font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-50 ${
            needsGeneration
              ? 'bg-white text-black hover:bg-white/90'
              : 'bg-[#1C1C1E] hover:bg-[#2C2C2E] text-white border border-white/[0.09]'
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
          className="col-span-3 flex items-center justify-center gap-2 rounded-2xl py-3.5 px-4 bg-[#25D366] hover:bg-[#22C35E] text-black text-[15px] font-bold transition-all duration-150 active:scale-[0.97] disabled:opacity-40"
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
