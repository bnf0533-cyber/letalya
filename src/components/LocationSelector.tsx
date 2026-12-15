import React from 'react';
import { MapPin, Sparkles } from 'lucide-react';
import {
  LOCATION_OPTIONS,
  type LocationStatus,
} from '../types';

interface LocationSelectorProps {
  location: LocationStatus;
  smartSuggested: LocationStatus;
  onChange: (next: LocationStatus) => void;
}

export const LocationSelector: React.FC<LocationSelectorProps> = ({
  location,
  smartSuggested,
  onChange,
}) => {
  const isUsingSmart = location !== 'none' && location === smartSuggested;

  return (
    <section aria-label="מיקום נוכחי" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between px-1 gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C1B5AE]">
          <MapPin className="w-3.5 h-3.5 text-[#E2B48C]" />
          <span>איפה אני עכשיו?</span>
        </span>

        {isUsingSmart ? (
          <span className="inline-flex items-center gap-1 text-[10.5px] text-[#E2B48C]/90">
            <Sparkles className="w-3 h-3" />
            <span>זוהה לפי השעה</span>
          </span>
        ) : location !== 'none' ? (
          <button
            type="button"
            onClick={() => onChange('none')}
            className="text-[10.5px] text-[#9A8F88] hover:text-[#F5EFEA] transition-colors"
          >
            ללא מיקום
          </button>
        ) : smartSuggested !== 'none' ? (
          <button
            type="button"
            onClick={() => onChange(smartSuggested)}
            className="inline-flex items-center gap-1 text-[10.5px] text-[#E2B48C] hover:text-[#FFF8F2] transition-colors"
          >
            <Sparkles className="w-3 h-3" />
            <span>זהה אוטומטית</span>
          </button>
        ) : (
          <span className="text-[10.5px] text-[#7F7670]">אופציונלי</span>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {LOCATION_OPTIONS.map((opt) => {
          const active = location === opt.id;
          const isSuggested = smartSuggested === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(active ? 'none' : opt.id)}
              title={`${opt.label} (${opt.hoursHint})`}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all duration-200 active:scale-95 border ${
                active
                  ? 'bg-[#8E2336]/85 border-[#E2B48C]/45 text-[#FFF8F2] shadow-[0_6px_14px_-6px_rgba(142,31,55,0.85)]'
                  : isSuggested
                  ? 'bg-[#E2B48C]/10 border-[#E2B48C]/30 text-[#E8C9A0] hover:text-[#FFF8F2]'
                  : 'bg-[#17131B]/80 border-white/[0.08] text-[#BEB3AB] hover:border-white/[0.18] hover:text-[#F5EFEA]'
              }`}
            >
              <span aria-hidden="true" className="text-xs leading-none">
                {opt.emoji}
              </span>
              <span>{opt.label}</span>
              {isSuggested && !active && (
                <span
                  aria-label="מומלץ לשעה זו"
                  className="w-1.5 h-1.5 rounded-full bg-[#E2B48C]"
                />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChange('none')}
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all duration-200 active:scale-95 border ${
            location === 'none'
              ? 'bg-[#8E2336]/85 border-[#E2B48C]/45 text-[#FFF8F2] shadow-[0_6px_14px_-6px_rgba(142,31,55,0.85)]'
              : 'bg-[#17131B]/80 border-white/[0.08] text-[#BEB3AB] hover:border-white/[0.18] hover:text-[#F5EFEA]'
          }`}
        >
          <span aria-hidden="true" className="text-xs leading-none">
            ✨
          </span>
          <span>חופשי</span>
        </button>
      </div>
    </section>
  );
};
