import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, KeyRound } from 'lucide-react';
import type { ModelAttemptError } from '../types';

interface ErrorDiagnosticsBannerProps {
  errors?: ModelAttemptError[];
  fallbackDetail?: string;
  isTotalFallback: boolean;
  onOpenSettings: () => void;
}

export const ErrorDiagnosticsBanner: React.FC<ErrorDiagnosticsBannerProps> = ({
  errors,
  fallbackDetail,
  isTotalFallback,
  onOpenSettings,
}) => {
  const list = errors && errors.length > 0 ? errors : [];
  const [expanded, setExpanded] = useState(isTotalFallback);

  useEffect(() => {
    setExpanded(isTotalFallback);
  }, [isTotalFallback, errors]);

  if (list.length === 0 && !fallbackDetail) return null;

  const hasAuthError = list.some((e) => e.category === 'auth');
  const hasQuotaError = list.some((e) => e.category === 'quota');

  const headerTitle = isTotalFallback
    ? hasAuthError
      ? 'מפתח API לא תקין או פג תוקף'
      : hasQuotaError
      ? 'מכסת המודלים מלאה כרגע'
      : 'המודלים לא ענו — נטענה הצעה מקומית'
    : `${list.length === 1 ? 'מודל אחד' : `${list.length} מודלים`} לא ענו (עבר לגיבוי)`;

  return (
    <div
      className={`rounded-2xl border px-3 py-2.5 text-xs transition-colors ${
        hasAuthError || isTotalFallback
          ? 'bg-rose-500/10 border-rose-500/30 text-rose-100'
          : 'bg-amber-500/10 border-amber-500/25 text-amber-100'
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 text-right"
      >
        <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
          {hasAuthError ? (
            <KeyRound className="w-3.5 h-3.5 shrink-0 text-rose-300" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
          )}
          <span className="truncate">{headerTitle}</span>
        </span>
        <span className="inline-flex items-center gap-1 shrink-0 text-[11px] opacity-85">
          <span>{expanded ? 'הסתר' : 'הצג שגיאה'}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-white/10 flex flex-col gap-2">
          {list.length > 0 ? (
            list.map((err, idx) => (
              <div
                key={`${err.provider}-${err.model}-${idx}`}
                className="rounded-xl bg-[#0E0B12]/75 border border-white/[0.08] p-2.5 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[11.5px] text-[#FFF8F2] truncate">
                    {err.model}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                      err.category === 'auth'
                        ? 'bg-rose-500/25 text-rose-200'
                        : err.category === 'quota'
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-white/10 text-[#C1B5AE]'
                    }`}
                  >
                    {err.status ? `HTTP ${err.status}` : err.category.toUpperCase()}
                  </span>
                </div>
                <div className="text-[11.5px] text-[#F5EFEA]/95 leading-snug">
                  {err.summaryHe}
                </div>
                {err.rawError && (
                  <pre
                    dir="ltr"
                    className="mt-1 rounded-lg bg-black/40 border border-white/[0.06] px-2 py-1.5 text-[10px] leading-relaxed text-[#BEB3AB] whitespace-pre-wrap break-words max-h-24 overflow-y-auto font-mono select-text"
                  >
                    {err.rawError}
                  </pre>
                )}
              </div>
            ))
          ) : (
            <div className="text-[11.5px] text-rose-200/95">{fallbackDetail}</div>
          )}

          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-medium text-[#FFF8F2] transition-colors"
            >
              <span>בדוק / החלף מפתחות בהגדרות ←</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
