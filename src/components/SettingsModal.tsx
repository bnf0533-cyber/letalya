import React, { useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  testApiKeyConnection,
  testGroqConnection,
  testOpenRouterConnection,
  type ApiTestResult,
} from '../services/gemini';
import { loadDetectedModel } from '../services/storage';
import { isValidWhatsAppPhone, normalizePhoneNumber } from '../services/whatsapp';
import {
  formatModelDisplayName,
  MODEL_OPTIONS,
  type GeminiModelChoice,
  type UserSettings,
} from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: UserSettings;
  historyCount: number;
  onClose: () => void;
  onSave: (next: UserSettings) => void;
  onClearCache: () => void;
  onClearHistory: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  historyCount,
  onClose,
  onSave,
  onClearCache,
  onClearHistory,
}) => {
  const [geminiKey, setGeminiKey] = useState(settings.geminiApiKey);
  const [openRouterKey, setOpenRouterKey] = useState(settings.openRouterApiKey ?? '');
  const [groqKey, setGroqKey] = useState(settings.groqApiKey ?? '');
  const [model, setModel] = useState<GeminiModelChoice>(settings.geminiModel ?? 'auto');
  const [phone, setPhone] = useState(settings.talyaPhone);
  const [context, setContext] = useState(settings.personalContext);
  const [writingStyle, setWritingStyle] = useState(settings.writingStyle ?? '');

  const [showGemini, setShowGemini] = useState(false);
  const [showOpenRouter, setShowOpenRouter] = useState(false);
  const [showGroq, setShowGroq] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [testingProvider, setTestingProvider] = useState<'gemini' | 'openrouter' | 'groq' | null>(
    null
  );
  const [geminiTest, setGeminiTest] = useState<ApiTestResult | null>(null);
  const [openRouterTest, setOpenRouterTest] = useState<ApiTestResult | null>(null);
  const [groqTest, setGroqTest] = useState<ApiTestResult | null>(null);

  useEffect(() => {
    if (isOpen) {
      setGeminiKey(settings.geminiApiKey);
      setOpenRouterKey(settings.openRouterApiKey ?? '');
      setGroqKey(settings.groqApiKey ?? '');
      setModel(settings.geminiModel ?? 'auto');
      setPhone(settings.talyaPhone);
      setContext(settings.personalContext);
      setWritingStyle(settings.writingStyle ?? '');
      setConfirmClear(false);
      setGeminiTest(null);
      setOpenRouterTest(null);
      setGroqTest(null);
    }
  }, [isOpen, settings]);

  const handleTestGemini = async () => {
    if (!geminiKey.trim() || testingProvider) return;
    setTestingProvider('gemini');
    setGeminiTest(null);
    const res = await testApiKeyConnection(geminiKey.trim());
    setGeminiTest(res);
    setTestingProvider(null);
  };

  const handleTestOpenRouter = async () => {
    if (!openRouterKey.trim() || testingProvider) return;
    setTestingProvider('openrouter');
    setOpenRouterTest(null);
    const res = await testOpenRouterConnection(openRouterKey.trim());
    setOpenRouterTest(res);
    setTestingProvider(null);
  };

  const handleTestGroq = async () => {
    if (!groqKey.trim() || testingProvider) return;
    setTestingProvider('groq');
    setGroqTest(null);
    const res = await testGroqConnection(groqKey.trim());
    setGroqTest(res);
    setTestingProvider(null);
  };

  if (!isOpen) return null;

  const normalizedPhone = normalizePhoneNumber(phone);
  const phoneValid = !phone.trim() || isValidWhatsAppPhone(phone);

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      geminiApiKey: geminiKey.trim(),
      openRouterApiKey: openRouterKey.trim(),
      groqApiKey: groqKey.trim(),
      geminiModel: model,
      talyaPhone: normalizedPhone,
      personalContext: context.trim(),
      writingStyle: writingStyle.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#13161F] border border-white/[0.1] shadow-2xl animate-sheet">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#13161F]/95 backdrop-blur-md border-b border-white/[0.07]">
          <h2 id="settings-title" className="text-lg font-semibold text-[#F5EFEA]">
            הגדרות
          </h2>
          <button
            id="close-settings-btn"
            type="button"
            onClick={onClose}
            aria-label="סגור הגדרות"
            className="rounded-full p-1.5 text-[#9A8F88] hover:text-[#F5EFEA] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-5 safe-bottom">
          {/* Talya's Phone Number */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="settings-phone"
              className="flex items-center gap-2 text-sm font-medium text-[#F5EFEA]"
            >
              <Phone className="w-4 h-4 text-[#E7A5AE]" />
              <span>מספר הוואטסאפ של טליה</span>
            </label>
            <input
              id="settings-phone"
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="972501234567"
              className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3.5 py-2.5 text-sm text-left text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70"
            />
            <span className={`text-[11px] ${phoneValid ? 'text-[#9A8F88]' : 'text-rose-400'}`}>
              {phoneValid
                ? 'פורמט בינלאומי ללא + (אפשר גם 050... ויומר אוטומטית)'
                : 'נראה שהמספר קצר מדי — הזן מספר מלא כולל קידומת מדינה'}
            </span>
            {normalizedPhone && phoneValid && (
              <div className="text-[11px] text-emerald-400/90 font-mono" dir="ltr">
                wa.me/{normalizedPhone}
              </div>
            )}
          </div>

          {/* Multi-Provider AI Keys Section */}
          <div className="rounded-2xl bg-white/[0.025] border border-white/[0.07] p-3.5 flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EFEA]">
                <KeyRound className="w-4 h-4 text-[#E7A5AE]" />
                <span>שרשרת ספקי AI (גיבוי אוטומטי בחינם)</span>
              </div>
              <p className="text-[11px] text-[#9A8F88] mt-1 leading-relaxed">
                האפליקציה מנסה אוטומטית לפי הסדר: <strong className="text-[#F5EFEA]">Gemini ← OpenRouter ← Groq</strong>. אם אחד מגיע למכסה, היא מדלגת מיד למודל חזק בספק הבא במקום לרדת למודל חלש.
              </p>
            </div>

            {/* 1. Gemini API Key */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-api-key" className="text-xs font-medium text-[#F5EFEA]">
                  1. Google Gemini (עדיפות ראשונה)
                </label>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#E7A5AE] hover:underline"
                >
                  <span>מפתח חינמי</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="relative">
                <input
                  id="settings-api-key"
                  type={showGemini ? 'text' : 'password'}
                  dir="ltr"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3 py-2 pr-9 text-xs text-left text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70"
                />
                <button
                  type="button"
                  aria-label={showGemini ? 'הסתר מפתח Gemini' : 'הצג מפתח Gemini'}
                  onClick={() => setShowGemini((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7F7670] hover:text-[#F5EFEA]"
                >
                  {showGemini ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              {geminiKey.trim() && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleTestGemini()}
                      disabled={Boolean(testingProvider)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-[#F5EFEA] disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3 text-[#E7A5AE]" />
                      <span>{testingProvider === 'gemini' ? 'בודק...' : 'בדוק Gemini'}</span>
                    </button>
                    {!geminiTest && loadDetectedModel(geminiKey.trim()) && (
                      <span className="text-[11px] text-emerald-300/90">
                        נבחר: {formatModelDisplayName(loadDetectedModel(geminiKey.trim()) || undefined)}
                      </span>
                    )}
                  </div>
                  {geminiTest && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                        geminiTest.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {geminiTest.ok
                        ? `מחובר! נבחר: ${formatModelDisplayName(geminiTest.bestModel)}`
                        : geminiTest.error}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. OpenRouter API Key (DeepSeek / Qwen / Llama Free) */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-openrouter-key" className="text-xs font-medium text-[#F5EFEA]">
                  2. OpenRouter (DeepSeek / Qwen בחינם)
                </label>
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#E7A5AE] hover:underline"
                >
                  <span>מפתח חינמי</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="relative">
                <input
                  id="settings-openrouter-key"
                  type={showOpenRouter ? 'text' : 'password'}
                  dir="ltr"
                  value={openRouterKey}
                  onChange={(e) => setOpenRouterKey(e.target.value)}
                  placeholder="sk-or-v1-..."
                  autoComplete="off"
                  className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3 py-2 pr-9 text-xs text-left text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70"
                />
                <button
                  type="button"
                  aria-label={showOpenRouter ? 'הסתר מפתח OpenRouter' : 'הצג מפתח OpenRouter'}
                  onClick={() => setShowOpenRouter((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7F7670] hover:text-[#F5EFEA]"
                >
                  {showOpenRouter ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              {openRouterKey.trim() && (
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTestOpenRouter()}
                    disabled={Boolean(testingProvider)}
                    className="self-start inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-[#F5EFEA] disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-[#E7A5AE]" />
                    <span>{testingProvider === 'openrouter' ? 'בודק...' : 'בדוק OpenRouter'}</span>
                  </button>
                  {openRouterTest && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                        openRouterTest.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {openRouterTest.ok
                        ? `מחובר! מודל פעיל: ${formatModelDisplayName(openRouterTest.bestModel)}`
                        : openRouterTest.error}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Groq API Key (Ultra-Fast Free Backup) */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-groq-key" className="text-xs font-medium text-[#F5EFEA]">
                  3. Groq (אלפי בקשות חינם ביום • מהיר)
                </label>
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#E7A5AE] hover:underline"
                >
                  <span>מפתח חינמי</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="relative">
                <input
                  id="settings-groq-key"
                  type={showGroq ? 'text' : 'password'}
                  dir="ltr"
                  value={groqKey}
                  onChange={(e) => setGroqKey(e.target.value)}
                  placeholder="gsk_..."
                  autoComplete="off"
                  className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3 py-2 pr-9 text-xs text-left text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70"
                />
                <button
                  type="button"
                  aria-label={showGroq ? 'הסתר מפתח Groq' : 'הצג מפתח Groq'}
                  onClick={() => setShowGroq((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7F7670] hover:text-[#F5EFEA]"
                >
                  {showGroq ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              {groqKey.trim() && (
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTestGroq()}
                    disabled={Boolean(testingProvider)}
                    className="self-start inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-[#F5EFEA] disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-[#E7A5AE]" />
                    <span>{testingProvider === 'groq' ? 'בודק...' : 'בדוק Groq'}</span>
                  </button>
                  {groqTest && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                        groqTest.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {groqTest.ok
                        ? `מחובר! מודל פעיל: ${formatModelDisplayName(groqTest.bestModel)}`
                        : groqTest.error}
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="flex items-start gap-1.5 text-[11px] text-[#9A8F88] leading-relaxed pt-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400/80" />
              <span>כל המפתחות נשמרים אך ורק באייפון שלך ב-localStorage ולא עולים לשום שרת.</span>
            </p>
          </div>

          {/* Gemini Model Preference */}
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm font-medium text-[#F5EFEA]">
              <Cpu className="w-4 h-4 text-[#E7A5AE]" />
              <span>עדיפות מודל ב-Gemini</span>
            </label>
            <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="בחירת מודל Gemini">
              {MODEL_OPTIONS.map((opt) => {
                const selected = model === opt.id;
                return (
                  <button
                    key={opt.id}
                    id={`model-opt-${opt.id}`}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setModel(opt.id)}
                    className={`w-full text-right rounded-xl px-3.5 py-2.5 border transition-all ${
                      selected
                        ? 'bg-[#9E2A3B]/20 border-[#C7475D]/60 text-[#F5EFEA]'
                        : 'bg-[#0D0F14]/80 border-white/[0.07] text-[#BEB3AB] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#F5EFEA]">
                        {opt.label}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          selected
                            ? 'bg-[#9E2A3B]/40 text-[#F5EFEA]'
                            : 'bg-white/[0.05] text-[#9A8F88]'
                        }`}
                      >
                        {opt.tier}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#9A8F88] mt-0.5 leading-snug">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Personal Context / Inside Details */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="settings-context"
              className="flex items-center gap-2 text-sm font-medium text-[#F5EFEA]"
            >
              <Sparkles className="w-4 h-4 text-[#E7A5AE]" />
              <span>פרטים אישיים והקשר פנימי ל-AI</span>
            </label>
            <textarea
              id="settings-context"
              rows={3}
              maxLength={320}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder='למשל: "אנחנו זוג חרדי שומר שבת, כינויים: טליוש, שפה חמה ומכבדת..."'
              className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3.5 py-2.5 text-sm text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70 resize-none leading-relaxed"
            />
            <span className="text-[11px] text-[#7F7670] text-left tabular-nums">
              {context.length}/320
            </span>
          </div>

          {/* Personal Writing Style / Voice Matching */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="settings-writing-style"
              className="flex items-center gap-2 text-sm font-medium text-[#F5EFEA]"
            >
              <Sparkles className="w-4 h-4 text-[#E7A5AE]" />
              <span>סגנון הכתיבה שלי (לאותנטיות מקסימלית)</span>
            </label>
            <textarea
              id="settings-writing-style"
              rows={3}
              maxLength={320}
              value={writingStyle}
              onChange={(e) => setWritingStyle(e.target.value)}
              placeholder='תאר איך אתה מדבר או הדבק 1–2 הודעות אמיתיות שכתבת לה'
              className="w-full rounded-xl bg-[#0D0F14] border border-white/[0.1] px-3.5 py-2.5 text-sm text-[#F5EFEA] placeholder:text-[#7F7670] focus:outline-none focus:border-[#C7475D]/70 resize-none leading-relaxed"
            />
            <span className="text-[11px] text-[#7F7670] text-left tabular-nums">
              {writingStyle.length}/320
            </span>
          </div>

          {/* Save Button */}
          <button
            id="save-settings-btn"
            type="submit"
            disabled={!phoneValid}
            className="w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 bg-[#8E2336] hover:bg-[#A82D42] text-[#F5EFEA] text-sm font-semibold shadow-lg transition-all active:scale-[0.98] disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>שמור הגדרות</span>
          </button>

          {/* iOS Install Hint */}
          {!isStandalone && (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-3.5 flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#E7A5AE] shrink-0 mt-0.5" />
              <div className="text-xs text-[#BEB3AB] leading-relaxed">
                <strong className="text-[#F5EFEA] font-medium block mb-0.5">
                  התקנה על מסך הבית באייפון
                </strong>
                בספארי, לחץ על כפתור השיתוף (↑) בתחתית המסך ובחר{' '}
                <span className="text-[#F5EFEA]">״הוסף למסך הבית״</span> לחוויה מלאה כאפליקציה.
              </div>
            </div>
          )}

          {/* Data Management */}
          <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClearCache}
              className="text-xs text-[#9A8F88] hover:text-[#F5EFEA] transition-colors"
            >
              נקה מטמון הודעות
            </button>

            {historyCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmClear) {
                    setConfirmClear(true);
                  } else {
                    onClearHistory();
                    setConfirmClear(false);
                  }
                }}
                className="inline-flex items-center gap-1 text-xs text-rose-400/90 hover:text-rose-300 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {confirmClear ? 'לחץ שוב לאישור מחיקה' : `מחק היסטוריה (${historyCount})`}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
