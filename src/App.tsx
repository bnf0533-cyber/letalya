import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookHeart, Clock, Feather, Settings } from 'lucide-react';
import { ComposeView } from './components/ComposeView';
import { HistoryView } from './components/HistoryView';
import { LinesBankView } from './components/LinesBankView';
import { SettingsModal } from './components/SettingsModal';
import {
  generateLoveMessage,
  getExpectedNextModelLabel,
  lookupCachedMessage,
  pickFallbackMessage,
} from './services/gemini';
import {
  addSentMessage,
  clearGenerationCache,
  clearHistory,
  deleteSentMessage,
  loadDraft,
  loadHistory,
  loadSettings,
  saveDraft,
  saveSettings,
} from './services/storage';
import { buildWhatsAppUrl } from './services/whatsapp';
import type {
  DraftState,
  MessageMode,
  SentMessage,
  UserSettings,
  VibeType,
} from './types';

type ActiveTab = 'compose' | 'lines' | 'history';

function isToday(ts: number): boolean {
  const now = new Date();
  const d = new Date(ts);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function createInitialDraft(history: SentMessage[]): DraftState {
  const saved = loadDraft();
  if (saved && saved.text.trim()) {
    return saved;
  }
  return {
    mode: 'letter',
    vibe: 'romantic',
    personalNote: '',
    text: pickFallbackMessage('letter', 'romantic', history),
    source: 'fallback',
    fallbackReason: null,
    updatedAt: Date.now(),
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('compose');
  const [selectedLinesCategory, setSelectedLinesCategory] = useState<string>('all');
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [history, setHistory] = useState<SentMessage[]>(() => loadHistory());
  const [draft, setDraft] = useState<DraftState>(() => createInitialDraft(loadHistory()));
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState<string | null>(null);
  const [activeModelLabel, setActiveModelLabel] = useState<string | null>(null);
  const [needsGeneration, setNeedsGeneration] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const generationIdRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  // Persist active draft on every change so accidental refreshes never waste API calls
  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  const runGeneration = useCallback(
    async (
      targetMode: MessageMode,
      targetVibe: VibeType,
      targetNote: string,
      forceRegenerate = false,
      excludeText?: string,
      overrideSettings?: UserSettings
    ) => {
      const requestId = ++generationIdRef.current;
      const effectiveSettings = overrideSettings ?? settings;
      const initialLabel = getExpectedNextModelLabel(effectiveSettings);
      setIsGenerating(true);
      setActiveModelLabel(initialLabel);
      setGeneratingStatus(`כותב עם ${initialLabel}...`);

      const result = await generateLoveMessage({
        mode: targetMode,
        vibe: targetVibe,
        personalNote: targetNote,
        settings: effectiveSettings,
        recentHistory: history,
        forceRegenerate,
        excludeText,
        onProgress: (statusText, modelLabel) => {
          if (requestId !== generationIdRef.current) return;
          setGeneratingStatus(statusText);
          if (modelLabel) setActiveModelLabel(modelLabel);
        },
      });

      if (requestId !== generationIdRef.current) return;

      setDraft((prev) => ({
        ...prev,
        mode: targetMode,
        vibe: targetVibe,
        personalNote: targetNote,
        text: result.text,
        source: result.source,
        modelUsed: result.modelUsed,
        fallbackReason: result.fallbackReason,
        errorDetail: result.errorDetail,
        updatedAt: Date.now(),
      }));
      setNeedsGeneration(false);
      setIsGenerating(false);
      setGeneratingStatus(null);
      setActiveModelLabel(null);

      if (result.fallbackReason === 'quota') {
        showToast('מכסת Gemini זמנית מלאה • נטענה הודעה מהמאגר המקומי');
      } else if (result.fallbackReason === 'offline') {
        showToast('אין חיבור לרשת • נטענה הודעה מהמאגר המקומי');
      } else if (result.errorDetail) {
        showToast(result.errorDetail);
      }
    },
    [settings, history, showToast]
  );

  const applySelectionWithoutApiCall = (
    nextMode: MessageMode,
    nextVibe: VibeType,
    nextNote: string
  ) => {
    const cached = lookupCachedMessage(nextMode, nextVibe, nextNote, settings);
    if (cached) {
      setDraft((prev) => ({
        ...prev,
        mode: nextMode,
        vibe: nextVibe,
        personalNote: nextNote,
        text: cached.text,
        source: 'ai',
        modelUsed: cached.modelUsed,
        fallbackReason: null,
        errorDetail: undefined,
        updatedAt: Date.now(),
      }));
      setNeedsGeneration(false);
    } else {
      setDraft((prev) => ({
        ...prev,
        mode: nextMode,
        vibe: nextVibe,
        personalNote: nextNote,
        updatedAt: Date.now(),
      }));
      setNeedsGeneration(true);
    }
  };

  const handleModeChange = (nextMode: MessageMode) => {
    if (nextMode === draft.mode) return;
    applySelectionWithoutApiCall(nextMode, draft.vibe, draft.personalNote);
  };

  const handleVibeChange = (nextVibe: VibeType) => {
    if (nextVibe === draft.vibe) return;
    applySelectionWithoutApiCall(draft.mode, nextVibe, draft.personalNote);
  };

  const handlePersonalNoteChange = (nextNote: string) => {
    applySelectionWithoutApiCall(draft.mode, draft.vibe, nextNote);
  };

  const handleTextChange = (nextText: string) => {
    setDraft((prev) => ({
      ...prev,
      text: nextText,
      source: 'edited',
      fallbackReason: null,
      errorDetail: undefined,
      updatedAt: Date.now(),
    }));
    setNeedsGeneration(false);
  };

  const handleRegenerate = (force = true) => {
    void runGeneration(draft.mode, draft.vibe, draft.personalNote, force, draft.text);
  };

  const handleCopyText = async (textToCopy: string) => {
    if (!textToCopy.trim()) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      showToast('ההודעה הועתקה ללוח');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('לא ניתן להעתיק אוטומטית בדפדפן זה');
    }
  };

  const handleSendWhatsApp = () => {
    const cleanText = draft.text.trim();
    if (!cleanText) return;

    const entry: SentMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      mode: draft.mode,
      vibe: draft.vibe,
      timestamp: Date.now(),
      source: draft.source,
      modelUsed: draft.modelUsed,
      personalNote: draft.personalNote.trim() || undefined,
    };

    const nextHistory = addSentMessage(entry);
    setHistory(nextHistory);

    // Clear the one-time personal note so it doesn't leak into the next message
    if (draft.personalNote.trim()) {
      setDraft((prev) => ({
        ...prev,
        personalNote: '',
        updatedAt: Date.now(),
      }));
    }

    const url = buildWhatsAppUrl(settings.talyaPhone, cleanText);
    showToast(
      settings.talyaPhone
        ? 'נשמר בהיסטוריה • פותח את וואטסאפ של טליה'
        : 'נשמר בהיסטוריה • פותח את וואטסאפ לבחירת צ׳אט'
    );

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = url;
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSendCuratedLine = (lineText: string, categoryLabel: string) => {
    const cleanText = lineText.trim();
    if (!cleanText) return;

    const entry: SentMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      mode: 'pulse',
      vibe: 'playful',
      timestamp: Date.now(),
      source: 'fallback',
      personalNote: categoryLabel,
    };

    const nextHistory = addSentMessage(entry);
    setHistory(nextHistory);

    const url = buildWhatsAppUrl(settings.talyaPhone, cleanText);
    showToast(
      settings.talyaPhone
        ? 'סומן כנשלח • פותח את וואטסאפ של טליה'
        : 'סומן כנשלח • פותח את וואטסאפ לבחירת צ׳אט'
    );

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = url;
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSaveSettings = (nextSettings: UserSettings) => {
    const apiChanged =
      nextSettings.geminiApiKey !== settings.geminiApiKey ||
      nextSettings.openRouterApiKey !== settings.openRouterApiKey ||
      nextSettings.groqApiKey !== settings.groqApiKey ||
      nextSettings.geminiModel !== settings.geminiModel;

    setSettings(nextSettings);
    saveSettings(nextSettings);
    showToast('ההגדרות נשמרו בהצלחה');

    const hasAnyKey = Boolean(
      nextSettings.geminiApiKey.trim() ||
        nextSettings.openRouterApiKey.trim() ||
        nextSettings.groqApiKey.trim()
    );

    // Immediately generate a fresh AI message when user adds/updates any AI key or model
    if (apiChanged && hasAnyKey) {
      void runGeneration(
        draft.mode,
        draft.vibe,
        draft.personalNote,
        true,
        draft.text,
        nextSettings
      );
    }
  };

  const handleReuseMessage = (item: SentMessage) => {
    setDraft({
      mode: item.mode,
      vibe: item.vibe,
      personalNote: item.personalNote ?? '',
      text: item.text,
      source: 'edited',
      fallbackReason: null,
      updatedAt: Date.now(),
    });
    setActiveTab('compose');
    showToast('ההודעה נטענה לעריכה');
  };

  const handleDeleteHistoryItem = (id: string) => {
    const next = deleteSentMessage(id);
    setHistory(next);
    showToast('ההודעה נמחקה מההיסטוריה');
  };

  const handleClearHistory = () => {
    clearHistory();
    setHistory([]);
    showToast('ההיסטוריה נוקתה');
  };

  const handleClearCache = () => {
    clearGenerationCache();
    showToast('מטמון ההודעות נוקה');
  };

  const todayCount = useMemo(
    () => history.filter((item) => isToday(item.timestamp)).length,
    [history]
  );

  const needsSetupDot = !settings.talyaPhone;

  return (
    <div className="min-h-dvh flex flex-col max-w-md mx-auto relative bg-black text-white">
      {/* Native iOS Translucent Top Header */}
      <header className="safe-top sticky top-0 z-30 px-4 pb-3 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="flex items-center justify-between pt-1">
          <div>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight text-white">
              לטליה
            </h1>
            <p className="text-[12px] text-[#8E8E93] mt-0.5">
              {todayCount > 0
                ? `נשלחו היום ${todayCount} ${todayCount === 1 ? 'הודעה' : 'הודעות'}`
                : 'מוכן לשליחה'}
            </p>
          </div>

          <button
            id="open-settings-btn"
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="פתח הגדרות"
            className="relative rounded-full p-2.5 bg-[#1C1C1E] hover:bg-[#2C2C2E] text-white transition-all active:scale-95"
          >
            <Settings className="w-5 h-5" />
            {needsSetupDot && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#25D366]"
              />
            )}
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 px-4 pt-3.5 pb-24">
        {activeTab === 'compose' ? (
          <ComposeView
            mode={draft.mode}
            vibe={draft.vibe}
            personalNote={draft.personalNote}
            text={draft.text}
            source={draft.source}
            modelUsed={draft.modelUsed}
            fallbackReason={draft.fallbackReason}
            errorDetail={draft.errorDetail}
            needsGeneration={needsGeneration}
            isGenerating={isGenerating}
            expectedModelLabel={getExpectedNextModelLabel(settings)}
            generatingStatus={generatingStatus}
            activeModelLabel={activeModelLabel}
            hasApiKey={Boolean(
              settings.geminiApiKey.trim() ||
                (settings.openRouterApiKey ?? '').trim() ||
                (settings.groqApiKey ?? '').trim()
            )}
            copied={copied}
            onModeChange={handleModeChange}
            onVibeChange={handleVibeChange}
            onPersonalNoteChange={handlePersonalNoteChange}
            onTextChange={handleTextChange}
            onGenerate={handleRegenerate}
            onSendWhatsApp={handleSendWhatsApp}
            onCopy={() => void handleCopyText(draft.text)}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : activeTab === 'lines' ? (
          <LinesBankView
            history={history}
            selectedCategory={selectedLinesCategory}
            onSelectCategory={setSelectedLinesCategory}
            onSendLine={handleSendCuratedLine}
            onCopyText={(t) => void handleCopyText(t)}
          />
        ) : (
          <HistoryView
            history={history}
            onReuse={handleReuseMessage}
            onDelete={handleDeleteHistoryItem}
            onCopyText={(t) => void handleCopyText(t)}
          />
        )}
      </main>

      {/* Subtle Floating Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 max-w-[90vw] rounded-full bg-[#2C2C2E] border border-white/10 px-4 py-2 text-xs font-medium text-white shadow-xl animate-fade-up whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Native iOS Bottom Tab Bar */}
      <nav
        aria-label="ניווט ראשי"
        className="ios-nav safe-bottom fixed bottom-0 left-0 right-0 z-30"
      >
        <div className="max-w-md mx-auto grid grid-cols-3 px-3 pt-2">
          <button
            id="nav-compose-btn"
            type="button"
            onClick={() => {
              setActiveTab('compose');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors ${
              activeTab === 'compose' ? 'text-white' : 'text-[#8E8E93]'
            }`}
          >
            <Feather className="w-5 h-5" />
            <span className="text-[11px] font-medium">כתיבה</span>
          </button>

          <button
            id="nav-lines-btn"
            type="button"
            onClick={() => {
              setActiveTab('lines');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors ${
              activeTab === 'lines' ? 'text-white' : 'text-[#8E8E93]'
            }`}
          >
            <BookHeart className="w-5 h-5" />
            <span className="text-[11px] font-medium">משפטים</span>
          </button>

          <button
            id="nav-history-btn"
            type="button"
            onClick={() => {
              setActiveTab('history');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors ${
              activeTab === 'history' ? 'text-white' : 'text-[#8E8E93]'
            }`}
          >
            <div className="relative">
              <Clock className="w-5 h-5" />
              {todayCount > 0 && (
                <span className="absolute -top-1 -left-2.5 min-w-[16px] h-4 px-1 rounded-full bg-white text-[10px] font-bold text-black flex items-center justify-center">
                  {todayCount}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium">היסטוריה</span>
          </button>
        </div>
      </nav>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        historyCount={history.length}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSaveSettings}
        onClearCache={handleClearCache}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}

export default App;
