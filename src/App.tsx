import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookHeart, Clock, Feather, Flame, Heart, Settings } from 'lucide-react';
import { ComposeView } from './components/ComposeView';
import { HistoryView } from './components/HistoryView';
import { IntimateView, type IntimateDraftState } from './components/IntimateView';
import { LinesBankView } from './components/LinesBankView';
import { SettingsModal } from './components/SettingsModal';
import {
  generateLoveMessage,
  getExpectedNextModelLabel,
  lookupCachedMessage,
  pickFallbackMessage,
} from './services/ai';
import {
  addRecentNote,
  addSentMessage,
  clearGenerationCache,
  clearHistory,
  deleteRecentNote,
  deleteSentMessage,
  loadDraft,
  loadHistory,
  loadLikedExamples,
  loadRecentNotes,
  loadSettings,
  markOrAddSentMessage,
  saveDraft,
  saveSettings,
  toggleLikedExample,
} from './services/storage';
import { buildWhatsAppUrl } from './services/whatsapp';
import {
  getSmartDefaultLocation,
  type DraftState,
  type IntimateOptions,
  type LocationStatus,
  type MessageMode,
  type SentMessage,
  type UserSettings,
  type VibeType,
} from './types';

type ActiveTab = 'compose' | 'intimate' | 'lines' | 'history';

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
  const [likedExamples, setLikedExamples] = useState<string[]>(() => loadLikedExamples());
  const [recentNotes, setRecentNotes] = useState<string[]>(() => loadRecentNotes());
  const [smartLocation, setSmartLocation] = useState<LocationStatus>(() =>
    getSmartDefaultLocation()
  );
  const [location, setLocation] = useState<LocationStatus>(() =>
    getSmartDefaultLocation()
  );
  const [draft, setDraft] = useState<DraftState>(() => createInitialDraft(loadHistory()));
  const [intimateDraft, setIntimateDraft] = useState<IntimateDraftState>({
    options: {
      pace: 'slow',
      boldness: 2,
      angle: 'buildup',
      timing: 'tonight',
      length: 'full',
    },
    personalNote: '',
    text: '',
    source: 'fallback',
    fallbackReason: null,
  });
  const [intimateNeedsGen, setIntimateNeedsGen] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState<string | null>(null);
  const [activeModelLabel, setActiveModelLabel] = useState<string | null>(null);
  const [needsGeneration, setNeedsGeneration] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const generationIdRef = useRef(0);
  const locationManuallySetRef = useRef(false);

  // Keep smart location synced with Israel time (09:30–18:30 base schedule)
  useEffect(() => {
    const syncSmartLocation = () => {
      const nextSmart = getSmartDefaultLocation();
      setSmartLocation(nextSmart);
      if (!locationManuallySetRef.current) {
        setLocation(nextSmart);
      }
    };
    const interval = window.setInterval(syncSmartLocation, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncSmartLocation();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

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
      if (targetNote.trim()) {
        setRecentNotes(addRecentNote(targetNote));
      }
      setIsGenerating(true);
      setActiveModelLabel(initialLabel);
      setGeneratingStatus(`כותב עם ${initialLabel}...`);

      const result = await generateLoveMessage({
        mode: targetMode,
        vibe: targetVibe,
        personalNote: targetNote,
        location,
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
        providerErrors: result.providerErrors,
        updatedAt: Date.now(),
      }));
      setNeedsGeneration(false);
      setIsGenerating(false);
      setGeneratingStatus(null);
      setActiveModelLabel(null);

      // Automatically log every fresh AI-generated message to history so nothing is ever lost
      if (result.source === 'ai' && !result.fromCache && result.text.trim()) {
        const genEntry: SentMessage = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          text: result.text.trim(),
          mode: targetMode,
          vibe: targetVibe,
          timestamp: Date.now(),
          source: 'ai',
          status: 'generated',
          modelUsed: result.modelUsed,
          personalNote: targetNote.trim() || undefined,
        };
        setHistory(addSentMessage(genEntry));
      }

      if (result.fallbackReason === 'quota') {
        showToast('מכסת Gemini זמנית מלאה • נטענה הודעה מהמאגר המקומי');
      } else if (result.fallbackReason === 'offline') {
        showToast('אין חיבור לרשת • נטענה הודעה מהמאגר המקומי');
      } else if (result.errorDetail) {
        showToast(result.errorDetail);
      }
    },
    [location, settings, history, showToast]
  );

  const applySelectionWithoutApiCall = (
    nextMode: MessageMode,
    nextVibe: VibeType,
    nextNote: string,
    nextLocation: LocationStatus = location
  ) => {
    const cached = lookupCachedMessage(nextMode, nextVibe, nextNote, settings, nextLocation);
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
        providerErrors: undefined,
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

  const handleLocationChange = (nextLocation: LocationStatus) => {
    locationManuallySetRef.current = nextLocation !== smartLocation;
    setLocation(nextLocation);
    applySelectionWithoutApiCall(draft.mode, draft.vibe, draft.personalNote, nextLocation);
    setIntimateNeedsGen(true);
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
      status: 'sent',
      modelUsed: draft.modelUsed,
      personalNote: draft.personalNote.trim() || undefined,
    };

    const nextHistory = markOrAddSentMessage(entry);
    setHistory(nextHistory);

    // Save and clear the one-time personal note so it doesn't leak into the next message
    if (draft.personalNote.trim()) {
      setRecentNotes(addRecentNote(draft.personalNote));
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

  const runIntimateGeneration = useCallback(
    async (overrideOptions?: IntimateOptions) => {
      const requestId = ++generationIdRef.current;
      const targetOptions = overrideOptions ?? intimateDraft.options;
      const targetNote = intimateDraft.personalNote;
      const targetMode: MessageMode = targetOptions.length === 'full' ? 'letter' : 'pulse';
      const initialLabel = getExpectedNextModelLabel(settings);

      if (targetNote.trim()) {
        setRecentNotes(addRecentNote(targetNote));
      }

      setIsGenerating(true);
      setActiveModelLabel(initialLabel);
      setGeneratingStatus(`כותב הזמנה עם ${initialLabel}...`);

      const result = await generateLoveMessage({
        mode: targetMode,
        vibe: 'intimate',
        personalNote: targetNote,
        location,
        settings,
        recentHistory: history,
        forceRegenerate: true,
        excludeText: intimateDraft.text,
        intimateOptions: targetOptions,
        onProgress: (statusText, modelLabel) => {
          if (requestId !== generationIdRef.current) return;
          setGeneratingStatus(statusText);
          if (modelLabel) setActiveModelLabel(modelLabel);
        },
      });

      if (requestId !== generationIdRef.current) return;

      setIntimateDraft((prev) => ({
        ...prev,
        options: targetOptions,
        text: result.text,
        source: result.source,
        modelUsed: result.modelUsed,
        fallbackReason: result.fallbackReason,
        errorDetail: result.errorDetail,
        providerErrors: result.providerErrors,
      }));
      setIntimateNeedsGen(false);
      setIsGenerating(false);
      setGeneratingStatus(null);
      setActiveModelLabel(null);

      if (result.source === 'ai' && !result.fromCache && result.text.trim()) {
        const genEntry: SentMessage = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          text: result.text.trim(),
          mode: targetMode,
          vibe: 'intimate',
          timestamp: Date.now(),
          source: 'ai',
          status: 'generated',
          modelUsed: result.modelUsed,
          personalNote: targetNote.trim() || undefined,
        };
        setHistory(addSentMessage(genEntry));
      }

      if (result.fallbackReason === 'quota') {
        showToast('מכסת AI זמנית מלאה • נטענה הצעה מהמאגר המקומי');
      } else if (result.fallbackReason === 'offline') {
        showToast('אין חיבור לרשת • נטענה הצעה מהמאגר המקומי');
      } else if (result.errorDetail) {
        showToast(result.errorDetail);
      }
    },
    [intimateDraft, location, settings, history, showToast]
  );

  const handleSendIntimateWhatsApp = () => {
    const cleanText = intimateDraft.text.trim();
    if (!cleanText) return;

    const entry: SentMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      mode: intimateDraft.options.length === 'full' ? 'letter' : 'pulse',
      vibe: 'intimate',
      timestamp: Date.now(),
      source: intimateDraft.source,
      status: 'sent',
      modelUsed: intimateDraft.modelUsed,
      personalNote: intimateDraft.personalNote.trim() || undefined,
    };

    setHistory(markOrAddSentMessage(entry));

    if (intimateDraft.personalNote.trim()) {
      setRecentNotes(addRecentNote(intimateDraft.personalNote));
      setIntimateDraft((prev) => ({ ...prev, personalNote: '' }));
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

  const handleSendIntimateTeaser = (teaserText: string) => {
    const cleanText = teaserText.trim();
    if (!cleanText) return;

    const entry: SentMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      mode: 'pulse',
      vibe: 'intimate',
      timestamp: Date.now(),
      source: 'fallback',
      status: 'sent',
      personalNote: 'הערב שלנו • טיזר מוכן',
    };

    setHistory(markOrAddSentMessage(entry));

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
    () =>
      history.filter((item) => item.status !== 'generated' && isToday(item.timestamp)).length,
    [history]
  );

  const needsSetupDot = !settings.talyaPhone;

  return (
    <div className="min-h-dvh flex flex-col max-w-md mx-auto relative">
      {/* Top App Header */}
      <header className="safe-top sticky top-0 z-30 px-4 pb-3 bg-[#0D0F14]/80 backdrop-blur-xl border-b border-white/[0.05]">
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2.5">
            <img
              src="./icons/icon-192.png"
              alt="סמל האפליקציה לטליה"
              className="w-9 h-9 rounded-xl shadow-md border border-white/10"
            />
            <div>
              <h1 className="font-editorial text-2xl font-bold leading-none tracking-tight text-[#F5EFEA]">
                לטליה
              </h1>
              <p className="text-[11px] text-[#9A8F88] mt-0.5 flex items-center gap-1">
                <Heart className="w-2.5 h-2.5 text-[#C7475D] fill-[#C7475D]" />
                <span>
                  {todayCount > 0
                    ? `נשלחו היום ${todayCount} ${todayCount === 1 ? 'הודעה' : 'הודעות'}`
                    : 'המילה הטובה של היום'}
                </span>
              </p>
            </div>
          </div>

          <button
            id="open-settings-btn"
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="פתח הגדרות"
            className="relative rounded-xl p-2.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[#BEB3AB] hover:text-[#F5EFEA] transition-all active:scale-95"
          >
            <Settings className="w-5 h-5" />
            {needsSetupDot && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C7475D]"
              />
            )}
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 px-4 pt-4 pb-32">
        {activeTab === 'compose' ? (
          <ComposeView
            mode={draft.mode}
            vibe={draft.vibe}
            location={location}
            smartLocation={smartLocation}
            personalNote={draft.personalNote}
            recentNotes={recentNotes}
            text={draft.text}
            source={draft.source}
            modelUsed={draft.modelUsed}
            fallbackReason={draft.fallbackReason}
            errorDetail={draft.errorDetail}
            providerErrors={draft.providerErrors}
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
            isLiked={likedExamples.includes(draft.text.trim())}
            onModeChange={handleModeChange}
            onVibeChange={handleVibeChange}
            onLocationChange={handleLocationChange}
            onPersonalNoteChange={handlePersonalNoteChange}
            onDeleteRecentNote={(note) => {
              setRecentNotes(deleteRecentNote(note));
              showToast('המצב הוסר מההיסטוריה');
            }}
            onTextChange={handleTextChange}
            onGenerate={handleRegenerate}
            onSendWhatsApp={handleSendWhatsApp}
            onCopy={() => void handleCopyText(draft.text)}
            onToggleLike={() => {
              const { list, liked } = toggleLikedExample(draft.text);
              setLikedExamples(list);
              showToast(
                liked
                  ? 'נשמר כדוגמה ⭐ ה-AI ילמד מהסגנון הזה!'
                  : 'הוסר מרשימת הדוגמאות ללמידה'
              );
            }}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : activeTab === 'intimate' ? (
          <IntimateView
            draft={intimateDraft}
            location={location}
            smartLocation={smartLocation}
            history={history}
            recentNotes={recentNotes}
            needsGeneration={intimateNeedsGen}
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
            isLiked={likedExamples.includes(intimateDraft.text.trim())}
            onOptionsChange={(nextOpts) => {
              setIntimateDraft((prev) => ({ ...prev, options: nextOpts }));
              setIntimateNeedsGen(true);
            }}
            onLocationChange={handleLocationChange}
            onPersonalNoteChange={(nextNote) => {
              setIntimateDraft((prev) => ({ ...prev, personalNote: nextNote }));
              setIntimateNeedsGen(true);
            }}
            onDeleteRecentNote={(note) => {
              setRecentNotes(deleteRecentNote(note));
              showToast('המצב הוסר מההיסטוריה');
            }}
            onTextChange={(nextText) => {
              setIntimateDraft((prev) => ({
                ...prev,
                text: nextText,
                source: 'edited',
                fallbackReason: null,
                errorDetail: undefined,
              }));
              setIntimateNeedsGen(false);
            }}
            onGenerate={(overrideOpts) => void runIntimateGeneration(overrideOpts)}
            onSendWhatsApp={handleSendIntimateWhatsApp}
            onSendQuickTeaser={handleSendIntimateTeaser}
            onCopy={() => void handleCopyText(intimateDraft.text)}
            onToggleLike={() => {
              const { list, liked } = toggleLikedExample(intimateDraft.text);
              setLikedExamples(list);
              showToast(
                liked
                  ? 'נשמר כדוגמה ⭐ ה-AI ילמד מהסגנון הזה!'
                  : 'הוסר מרשימת הדוגמאות ללמידה'
              );
            }}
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
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 max-w-[90vw] rounded-full bg-[#1C202C]/95 border border-white/12 px-4 py-2 text-xs font-medium text-[#F5EFEA] shadow-xl backdrop-blur-md animate-fade-up whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Floating Glass Island Dock (iOS Modern Style — 4 Tabs) */}
      <div className="safe-bottom-float fixed left-3 right-3 z-30 pointer-events-none">
        <nav
          aria-label="ניווט ראשי"
          className="floating-dock pointer-events-auto max-w-[420px] mx-auto rounded-full p-1.5 grid grid-cols-4 gap-1"
        >
          <button
            id="nav-compose-btn"
            type="button"
            onClick={() => {
              setActiveTab('compose');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex items-center justify-center gap-1 py-2.5 rounded-full text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              activeTab === 'compose'
                ? 'wine-gradient text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(142,31,55,0.85)]'
                : 'text-[#9A8F88] hover:text-[#F7F1EB]'
            }`}
          >
            <Feather className="w-3.5 h-3.5 shrink-0" />
            <span>כתיבה</span>
          </button>

          <button
            id="nav-intimate-btn"
            type="button"
            onClick={() => {
              setActiveTab('intimate');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex items-center justify-center gap-1 py-2.5 rounded-full text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              activeTab === 'intimate'
                ? 'wine-gradient text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(199,71,93,0.9)]'
                : 'text-[#E7A5AE]/85 hover:text-[#FFF8F2]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span>הערב</span>
          </button>

          <button
            id="nav-lines-btn"
            type="button"
            onClick={() => {
              setActiveTab('lines');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex items-center justify-center gap-1 py-2.5 rounded-full text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              activeTab === 'lines'
                ? 'wine-gradient text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(142,31,55,0.85)]'
                : 'text-[#9A8F88] hover:text-[#F7F1EB]'
            }`}
          >
            <BookHeart className="w-3.5 h-3.5 shrink-0" />
            <span>משפטים</span>
          </button>

          <button
            id="nav-history-btn"
            type="button"
            onClick={() => {
              setActiveTab('history');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex items-center justify-center gap-1 py-2.5 rounded-full text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              activeTab === 'history'
                ? 'wine-gradient text-[#FFF8F2] shadow-[0_6px_18px_-6px_rgba(142,31,55,0.85)]'
                : 'text-[#9A8F88] hover:text-[#F7F1EB]'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>היסטוריה</span>
            {todayCount > 0 && (
              <span
                className={`min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center ${
                  activeTab === 'history'
                    ? 'bg-white/25 text-white'
                    : 'bg-[#8E1F37] text-[#FFF8F2]'
                }`}
              >
                {todayCount}
              </span>
            )}
          </button>
        </nav>
      </div>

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
