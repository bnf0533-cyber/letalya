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
    <div className="flex flex-col gap-3.5 pb-6 animate-fade-up">
      {/* Native iOS Summary Card */}
      <section aria-label="סיכום משפטים מוכנים" className="ios-card rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-white">משפטים מוכנים</h2>
            <p className="text-xs text-[#8E8E93] mt-0.5 tabular-nums">
              נשלחו {totalSentCount} מתוך {allLines.length} • {remainingInView} פנויים
            </p>
          </div>

          <button
            id="random-unsent-btn"
            type="button"
            onClick={handlePickRandomUnsent}
            disabled={remainingInView === 0}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold bg-white text-black hover:bg-white/90 transition-all active:scale-95 disabled:opacity-40 shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>שלוף אקראי</span>
          </button>
        </div>

        {/* Minimalist Progress Bar */}
        <div className="h-1 w-full rounded-full bg-[#2C2C2E] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#30D158] transition-all duration-300"
            style={{ width: `${Math.round((totalSentCount / allLines.length) * 100)}%` }}
          />
        </div>

        <div className="flex items-center justify-between">
          <button
            id="toggle-hide-sent-btn"
            type="button"
            onClick={() => setHideSent((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              hideSent
                ? 'bg-white text-black'
                : 'bg-[#2C2C2E] text-[#EBEBF5]/80 hover:text-white'
            }`}
          >
            {hideSent ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{hideSent ? 'מסתיר משפטים שנשלחו' : 'הסתר משפטים שנשלחו'}</span>
          </button>
        </div>
      </section>

      {/* Monochrome iOS Category Filter Pills */}
      <div
        role="tablist"
        aria-label="קטגוריות משפטים"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === 'all'}
          onClick={() => onSelectCategory('all')}
          className={`shrink-0 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all active:scale-95 ${
            selectedCategory === 'all'
              ? 'bg-white text-black font-semibold'
              : 'bg-[#1C1C1E] text-[#8E8E93] hover:text-white'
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
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all active:scale-95 ${
                active
                  ? 'bg-white text-black font-semibold'
                  : 'bg-[#1C1C1E] text-[#8E8E93] hover:text-white'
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
        <div className="ios-card rounded-2xl p-8 text-center flex flex-col items-center gap-2">
          <CheckCircle2 className="w-7 h-7 text-[#30D158]" />
          <p className="text-sm font-medium text-white">
            כבר שלחת את כל המשפטים בקטגוריה הזו
          </p>
          <button
            type="button"
            onClick={() => setHideSent(false)}
            className="text-xs text-[#0A84FF] hover:underline mt-1"
          >
            הצג גם משפטים שנשלחו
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
                className={`ios-card rounded-2xl p-4 flex flex-col gap-3 transition-all ${
                  isHighlighted
                    ? 'ring-1 ring-white bg-[#242426]'
                    : isSent
                      ? 'opacity-65'
                      : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {cat && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E93]">
                      <span>{cat.emoji}</span>
                      <span>{cat.shortLabel}</span>
                    </span>
                  )}

                  {isSent && sentTs ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#30D158]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>כבר נשלח • {formatShortDate(sentTs)}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#636366]">עוד לא נשלח</span>
                  )}
                </div>

                <p className="text-[15.5px] leading-relaxed text-white">{line.text}</p>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => onCopyText(line.text)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#8E8E93] hover:text-white bg-[#2C2C2E] transition-colors active:scale-95"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendClick(line)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all active:scale-95 ${
                      isConfirming
                        ? 'bg-amber-500 text-black'
                        : isSent
                          ? 'bg-[#2C2C2E] hover:bg-[#3A3A3C] text-white'
                          : 'bg-[#25D366] hover:bg-[#22C35E] text-black'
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
