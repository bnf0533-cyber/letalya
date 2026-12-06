import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Flame,
  MessageCircleHeart,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatModelDisplayName,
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

  // If nothing sent today yet, check starting from yesterday so streak doesn't feel lost mid-morning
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
  const [filterMode, setFilterMode] = useState<
    'all' | 'sent' | 'generated' | MessageMode
  >('all');

  const sentHistory = useMemo(
    () => history.filter((item) => item.status !== 'generated'),
    [history]
  );

  const generatedCount = history.length - sentHistory.length;

  const todayStats = useMemo(() => {
    const now = Date.now();
    const todayItems = sentHistory.filter((item) => isSameDay(item.timestamp, now));
    const lettersToday = todayItems.filter((item) => item.mode === 'letter').length;
    const pulsesToday = todayItems.filter((item) => item.mode === 'pulse').length;
    const streak = computeStreakDays(sentHistory);
    return { lettersToday, pulsesToday, streak, totalToday: todayItems.length };
  }, [sentHistory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (filterMode === 'sent' && item.status === 'generated') return false;
      if (filterMode === 'generated' && item.status !== 'generated') return false;
      if (
        (filterMode === 'letter' || filterMode === 'pulse') &&
        item.mode !== filterMode
      ) {
        return false;
      }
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
    <div className="flex flex-col gap-4 pb-6 animate-fade-up">
      {/* Today's Tracker Summary Card */}
      <section aria-label="מעקב היום" className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F5EFEA]">היום לטליה</h2>
          <span className="text-xs text-[#9A8F88]">
            {new Date().toLocaleDateString('he-IL', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.05] p-3 text-center">
            <div className="flex items-center justify-center mb-1">
              <CheckCircle2
                className={`w-4 h-4 ${
                  todayStats.lettersToday > 0 ? 'text-emerald-400' : 'text-[#7F7670]'
                }`}
              />
            </div>
            <div className="text-base font-bold text-[#F5EFEA]">
              {todayStats.lettersToday > 0 ? 'נשלח' : 'טרם'}
            </div>
            <div className="text-[11px] text-[#9A8F88] mt-0.5">מכתב יומי</div>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.05] p-3 text-center">
            <div className="flex items-center justify-center mb-1">
              <MessageCircleHeart className="w-4 h-4 text-[#E7A5AE]" />
            </div>
            <div className="text-base font-bold text-[#F5EFEA] tabular-nums">
              {todayStats.pulsesToday}
            </div>
            <div className="text-[11px] text-[#9A8F88] mt-0.5">הודעות קצרות</div>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.05] p-3 text-center">
            <div className="flex items-center justify-center mb-1">
              <Flame className="w-4 h-4 text-amber-400/90" />
            </div>
            <div className="text-base font-bold text-[#F5EFEA] tabular-nums">
              {todayStats.streak}
            </div>
            <div className="text-[11px] text-[#9A8F88] mt-0.5">ימים ברצף</div>
          </div>
        </div>
      </section>

      {/* Search & Mode Filter */}
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#7F7670] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="history-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש בהודעות ומכתבים קודמים..."
            className="w-full rounded-xl bg-[#151821]/90 border border-white/[0.08] pr-10 pl-9 py-2.5 text-sm text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/60 transition-colors"
          />
          {query && (
            <button
              type="button"
              aria-label="נקה חיפוש"
              onClick={() => setQuery('')}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7F7670] hover:text-[#F5EFEA]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: `הכל (${history.length})` },
              { id: 'sent', label: `נשלחו (${sentHistory.length})` },
              { id: 'generated', label: `נוצרו ע״י AI (${generatedCount})` },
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
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-all active:scale-95 border ${
                  active
                    ? 'bg-[#8E2336] border-[#C7475D]/50 text-[#F5EFEA]'
                    : 'bg-white/[0.03] border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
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
        <div className="glass-card rounded-3xl p-8 text-center flex flex-col items-center gap-2">
          <MessageCircleHeart className="w-8 h-8 text-[#9E2A3B]/80" />
          <p className="text-sm font-medium text-[#F5EFEA]">
            {history.length === 0
              ? 'עדיין אין הודעות בהיסטוריה'
              : 'לא נמצאו הודעות תואמות לחיפוש'}
          </p>
          <p className="text-xs text-[#9A8F88] max-w-[260px]">
            {history.length === 0
              ? 'כל הודעה שה-AI יוצר או שאתה שולח בוואטסאפ תישמר כאן אוטומטית.'
              : 'נסה לחפש מילה אחרת או להחליף סינון.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((item) => {
            const vibeInfo = vibeMap[item.vibe];
            const isGeneratedOnly = item.status === 'generated';
            return (
              <article
                key={item.id}
                className="glass-card rounded-2xl p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isGeneratedOnly ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#E8C9A0]/12 border border-[#E8C9A0]/25 text-[#E8C9A0] px-2 py-0.5 font-medium">
                        <Sparkles className="w-3 h-3" />
                        <span>
                          נוצר ע״י AI
                          {item.modelUsed
                            ? ` • ${formatModelDisplayName(item.modelUsed)}`
                            : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 px-2 py-0.5 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>נשלח</span>
                      </span>
                    )}
                    <span className="rounded-md bg-[#9E2A3B]/25 text-[#F0C8B8] px-2 py-0.5 font-medium">
                      {MODE_LABELS[item.mode].title}
                    </span>
                    {vibeInfo && (
                      <span className="rounded-md bg-white/[0.05] text-[#BEB3AB] px-2 py-0.5">
                        {vibeInfo.emoji} {vibeInfo.shortLabel}
                      </span>
                    )}
                  </div>
                  <time className="text-[#7F7670] shrink-0">
                    {formatHebrewTimestamp(item.timestamp)}
                  </time>
                </div>

                {item.personalNote && (
                  <div className="text-[11px] text-[#E7A5AE]/90 bg-[#9E2A3B]/10 rounded-lg px-2.5 py-1 w-fit">
                    הקשר: {item.personalNote}
                  </div>
                )}

                <p
                  className={`whitespace-pre-line text-[#F5EFEA]/95 ${
                    item.mode === 'letter'
                      ? 'font-editorial text-[16.5px] leading-[1.68]'
                      : 'text-sm leading-relaxed'
                  }`}
                >
                  {item.text}
                </p>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => onCopyText(item.text)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#BEB3AB] hover:text-[#F5EFEA] hover:bg-white/[0.06] transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReuse(item)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#E7A5AE] hover:text-[#F5EFEA] hover:bg-[#9E2A3B]/20 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>טען לעריכה</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label="מחק מההיסטוריה"
                    className="inline-flex items-center justify-center rounded-lg p-1.5 text-[#7F7670] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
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
