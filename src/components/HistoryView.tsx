import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Flame,
  MessageSquare,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MODE_LABELS,
  VIBE_OPTIONS,
  type MessageMode,
  type SentMessage,
} from '../types';

interface HistoryViewProps {
  history: SentMessage[];
  onReuse: (item: SentMessage) => void;
  onDelete: (id: string) => void;
  onCopyText: (text: string) => void;
}

function isSameDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function computeStreakDays(history: SentMessage[]): number {
  if (history.length === 0) return 0;
  const uniqueDays = new Set(history.map((h) => getDayKey(h.timestamp)));
  const cursor = new Date();
  let streak = 0;

  if (!uniqueDays.has(getDayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (uniqueDays.has(getDayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function formatHebrewTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = Date.now();
  const yesterday = now - 86400000;
  const timeStr = date.toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSameDay(ts, now)) {
    return `היום, ${timeStr}`;
  }
  if (isSameDay(ts, yesterday)) {
    return `אתמול, ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString('he-IL', {
    day: 'numeric',
    month: 'short',
  });
  return `${dateStr}, ${timeStr}`;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onReuse,
  onDelete,
  onCopyText,
}) => {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | MessageMode>('all');

  const todayStats = useMemo(() => {
    const now = Date.now();
    const todayItems = history.filter((item) => isSameDay(item.timestamp, now));
    const lettersToday = todayItems.filter((item) => item.mode === 'letter').length;
    const pulsesToday = todayItems.filter((item) => item.mode === 'pulse').length;
    const streak = computeStreakDays(history);
    return { lettersToday, pulsesToday, streak, totalToday: todayItems.length };
  }, [history]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (filterMode !== 'all' && item.mode !== filterMode) return false;
      if (!q) return true;
      return (
        item.text.toLowerCase().includes(q) ||
        (item.personalNote && item.personalNote.toLowerCase().includes(q))
      );
    });
  }, [history, query, filterMode]);

  const vibeMap = useMemo(
    () => Object.fromEntries(VIBE_OPTIONS.map((v) => [v.id, v])),
    []
  );

  return (
    <div className="flex flex-col gap-3.5 pb-6 animate-fade-up">
      {/* Native iOS Inset Grouped Stats */}
      <section aria-label="מעקב היום" className="ios-card rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-white">היום</h2>
          <span className="text-xs text-[#8E8E93]">
            {new Date().toLocaleDateString('he-IL', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.08]">
          <div className="text-center px-2">
            <div className="flex items-center justify-center mb-1">
              <CheckCircle2
                className={`w-4 h-4 ${
                  todayStats.lettersToday > 0 ? 'text-[#30D158]' : 'text-[#636366]'
                }`}
              />
            </div>
            <div className="text-base font-bold text-white">
              {todayStats.lettersToday > 0 ? 'נשלח' : 'טרם'}
            </div>
            <div className="text-[11px] text-[#8E8E93] mt-0.5">מכתב יומי</div>
          </div>

          <div className="text-center px-2">
            <div className="flex items-center justify-center mb-1">
              <MessageSquare className="w-4 h-4 text-white/80" />
            </div>
            <div className="text-base font-bold text-white tabular-nums">
              {todayStats.pulsesToday}
            </div>
            <div className="text-[11px] text-[#8E8E93] mt-0.5">הודעות קצרות</div>
          </div>

          <div className="text-center px-2">
            <div className="flex items-center justify-center mb-1">
              <Flame className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-base font-bold text-white tabular-nums">
              {todayStats.streak}
            </div>
            <div className="text-[11px] text-[#8E8E93] mt-0.5">ימים ברצף</div>
          </div>
        </div>
      </section>

      {/* Native iOS Search Bar & Filter Pills */}
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#636366] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="history-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש בהודעות שנשלחו..."
            className="w-full rounded-xl bg-[#1C1C1E] pr-10 pl-9 py-2.5 text-sm text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-white/25"
          />
          {query && (
            <button
              type="button"
              aria-label="נקה חיפוש"
              onClick={() => setQuery('')}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8E8E93] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: `הכל (${history.length})` },
              { id: 'letter', label: 'מכתבים' },
              { id: 'pulse', label: 'קצרות' },
            ] as const
          ).map((pill) => {
            const active = filterMode === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterMode(pill.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all active:scale-95 ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'bg-[#1C1C1E] text-[#8E8E93] hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* History Log List */}
      {filtered.length === 0 ? (
        <div className="ios-card rounded-2xl p-8 text-center flex flex-col items-center gap-2">
          <MessageSquare className="w-7 h-7 text-[#636366]" />
          <p className="text-sm font-medium text-white">
            {history.length === 0
              ? 'עדיין לא נשלחו הודעות'
              : 'לא נמצאו הודעות תואמות'}
          </p>
          <p className="text-xs text-[#8E8E93] max-w-[260px]">
            {history.length === 0
              ? 'ברגע שתלחץ על "שלח בוואטסאפ", ההודעה תישמר כאן אוטומטית.'
              : 'נסה מילה אחרת או סינון אחר.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((item) => {
            const vibeInfo = vibeMap[item.vibe];
            return (
              <article
                key={item.id}
                className="ios-card rounded-2xl p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="rounded-md bg-[#2C2C2E] text-white px-2 py-0.5 font-medium">
                      {MODE_LABELS[item.mode].title}
                    </span>
                    {vibeInfo && (
                      <span className="text-[#8E8E93]">
                        {vibeInfo.emoji} {vibeInfo.shortLabel}
                      </span>
                    )}
                  </div>
                  <time className="text-[#636366] shrink-0 tabular-nums">
                    {formatHebrewTimestamp(item.timestamp)}
                  </time>
                </div>

                {item.personalNote && (
                  <div className="text-[11px] text-[#8E8E93] bg-[#2C2C2E] rounded-lg px-2.5 py-1 w-fit">
                    {item.personalNote}
                  </div>
                )}

                <p className="whitespace-pre-line text-[15px] leading-relaxed text-white/95">
                  {item.text}
                </p>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => onCopyText(item.text)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#8E8E93] hover:text-white hover:bg-[#2C2C2E] transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReuse(item)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-white hover:bg-[#2C2C2E] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>טען לעריכה</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label="מחק מההיסטוריה"
                    className="inline-flex items-center justify-center rounded-lg p-1.5 text-[#636366] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
