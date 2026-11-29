import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Send,
  Shuffle,
} from 'lucide-react';
import curatedData from '../data/curatedLines.json';
import type { SentMessage } from '../types';

interface CuratedCategory {
  id: string;
  label: string;
  shortLabel: string;
  emoji: string;
}

interface CuratedLine {
  id: string;
  categoryId: string;
  text: string;
}

interface LinesBankViewProps {
  history: SentMessage[];
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onSendLine: (text: string, categoryLabel: string) => void;
  onCopyText: (text: string) => void;
}

function normalizeText(str: string): string {
  return str.trim().replace(/\s+/g, ' ');
}

function formatShortDate(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'היום';
  }
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' });
}

export const LinesBankView: React.FC<LinesBankViewProps> = ({
  history,
  selectedCategory,
  onSelectCategory,
  onSendLine,
  onCopyText,
}) => {
  const categories = curatedData.categories as CuratedCategory[];
  const allLines = curatedData.lines as CuratedLine[];

  const [hideSent, setHideSent] = useState(false);
  const [confirmResendId, setConfirmResendId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // Map normalized sentence text -> most recent sent timestamp
  const sentMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of history) {
      const key = normalizeText(item.text);
      const existing = map.get(key);
      if (!existing || item.timestamp > existing) {
        map.set(key, item.timestamp);
      }
    }
    return map;
  }, [history]);

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );

  const totalSentCount = useMemo(
    () => allLines.filter((l) => sentMap.has(normalizeText(l.text))).length,
    [allLines, sentMap]
  );

  const visibleLines = useMemo(() => {
    return allLines.filter((line) => {
      if (selectedCategory !== 'all' && line.categoryId !== selectedCategory) {
        return false;
      }
      if (hideSent && sentMap.has(normalizeText(line.text))) {
        return false;
      }
      return true;
    });
  }, [allLines, selectedCategory, hideSent, sentMap]);

  const handlePickRandomUnsent = () => {
    const pool = allLines.filter(
      (line) =>
        (selectedCategory === 'all' || line.categoryId === selectedCategory) &&
        !sentMap.has(normalizeText(line.text))
    );
    if (pool.length === 0) return;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    setHighlightedId(chosen.id);
    const el = document.getElementById(`line-card-${chosen.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleSendClick = (line: CuratedLine) => {
    const alreadySent = sentMap.has(normalizeText(line.text));
    if (alreadySent && confirmResendId !== line.id) {
      setConfirmResendId(line.id);
      return;
    }
    setConfirmResendId(null);
    const cat = categoryMap[line.categoryId];
    onSendLine(line.text, cat ? `${cat.emoji} ${cat.label}` : 'משפט מוכן');
  };

  const remainingInView = useMemo(
    () =>
      allLines.filter(
        (l) =>
          (selectedCategory === 'all' || l.categoryId === selectedCategory) &&
          !sentMap.has(normalizeText(l.text))
      ).length,
    [allLines, selectedCategory, sentMap]
  );

  return (
    <div className="flex flex-col gap-4 pb-6 animate-fade-up">
      {/* Summary & Quick Controls Header */}
      <section aria-label="סיכום משפטים מוכנים" className="glass-card rounded-3xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#F5EFEA]">משפטים מוכנים לשליחה</h2>
            <p className="text-xs text-[#9A8F88] mt-0.5">
              נשלחו {totalSentCount} מתוך {allLines.length} • ללא שימוש ב-AI
            </p>
          </div>

          <button
            id="random-unsent-btn"
            type="button"
            onClick={handlePickRandomUnsent}
            disabled={remainingInView === 0}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold bg-[#8E2336] hover:bg-[#A82D42] text-[#F5EFEA] transition-all active:scale-95 disabled:opacity-40 shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>שלוף אקראי</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#C7475D] to-[#8E2336] transition-all duration-300"
            style={{ width: `${Math.round((totalSentCount / allLines.length) * 100)}%` }}
          />
        </div>

        {/* Hide Already Sent Toggle */}
        <div className="flex items-center justify-between pt-0.5">
          <button
            id="toggle-hide-sent-btn"
            type="button"
            onClick={() => setHideSent((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              hideSent
                ? 'bg-[#9E2A3B]/25 text-[#F0C8B8]'
                : 'bg-white/[0.04] text-[#BEB3AB] hover:text-[#F5EFEA]'
            }`}
          >
            {hideSent ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{hideSent ? 'מסתיר משפטים שכבר נשלחו' : 'הסתר משפטים שכבר נשלחו'}</span>
          </button>
          <span className="text-[11px] text-[#7F7670] tabular-nums">
            {remainingInView} פנויים
          </span>
        </div>
      </section>

      {/* Category Filter Pills */}
      <div
        role="tablist"
        aria-label="קטגוריות משפטים"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === 'all'}
          onClick={() => onSelectCategory('all')}
          className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 border ${
            selectedCategory === 'all'
              ? 'bg-[#8E2336] border-[#C7475D]/60 text-[#F5EFEA]'
              : 'bg-[#151821]/85 border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
          }`}
        >
          הכל ({allLines.length})
        </button>

        {categories.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectCategory(cat.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 border ${
                active
                  ? 'bg-[#8E2336] border-[#C7475D]/60 text-[#F5EFEA]'
                  : 'bg-[#151821]/85 border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA]'
              }`}
            >
              <span aria-hidden="true">{cat.emoji}</span>
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Lines List */}
      {visibleLines.length === 0 ? (
        <div className="glass-card rounded-3xl p-8 text-center flex flex-col items-center gap-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400/80" />
          <p className="text-sm font-medium text-[#F5EFEA]">
            כבר שלחת את כל המשפטים בקטגוריה הזו!
          </p>
          <button
            type="button"
            onClick={() => setHideSent(false)}
            className="text-xs text-[#E7A5AE] underline mt-1"
          >
            הצג גם משפטים שכבר נשלחו
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleLines.map((line) => {
            const sentTs = sentMap.get(normalizeText(line.text));
            const isSent = Boolean(sentTs);
            const cat = categoryMap[line.categoryId];
            const isConfirming = confirmResendId === line.id;
            const isHighlighted = highlightedId === line.id;

            return (
              <article
                key={line.id}
                id={`line-card-${line.id}`}
                className={`glass-card rounded-2xl p-4 flex flex-col gap-3 transition-all ${
                  isHighlighted
                    ? 'ring-1 ring-[#C7475D] bg-[#9E2A3B]/15'
                    : isSent
                      ? 'opacity-70'
                      : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {cat && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-[#BEB3AB]">
                      <span>{cat.emoji}</span>
                      <span>{cat.shortLabel}</span>
                    </span>
                  )}

                  {isSent && sentTs ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>כבר נשלח • {formatShortDate(sentTs)}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#7F7670]">עוד לא נשלח</span>
                  )}
                </div>

                <p className="text-[15.5px] leading-relaxed text-[#F5EFEA]">{line.text}</p>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onCopyText(line.text)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#BEB3AB] hover:text-[#F5EFEA] bg-white/[0.04] hover:bg-white/[0.08] transition-colors active:scale-95"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendClick(line)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all active:scale-95 ${
                      isConfirming
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : isSent
                          ? 'bg-white/[0.08] hover:bg-white/[0.12] text-[#F5EFEA] border border-white/10'
                          : 'bg-[#1E8E5A] hover:bg-[#22A065] text-white shadow-[0_6px_16px_-6px_rgba(30,142,90,0.7)]'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {isConfirming
                        ? 'נשלח בעבר — לחץ שוב לשליחה'
                        : isSent
                          ? 'שלח שוב בוואטסאפ'
                          : 'שלח בוואטסאפ'}
                    </span>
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
