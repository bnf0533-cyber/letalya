import type { MessageMode } from '../../types';
import { saveDetectedModel } from '../storage';
import { isValidHebrewOutput, sanitizeOutput } from './prompts';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1';
const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

const GEMINI_TIMEOUT_MS = 22000;
const FAST_PROVIDER_TIMEOUT_MS = 15000;

export const STATIC_GEMINI_STRONG = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-4-neon',
  'gemini-4-carbon',
];

const STATIC_OPENROUTER_FREE = [
  'deepseek/deepseek-chat-v3-0324:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-r1:free',
  'qwen/qwen3-235b-a22b:free',
  'openrouter/free',
];

const STATIC_GROQ_MODELS = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'moonshotai/kimi-k2-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
];

export interface ProviderCallResult {
  text?: string;
  status: number;
  errorMessage?: string;
}

export interface ApiTestResult {
  ok: boolean;
  bestModel?: string;
  availableModels: string[];
  error?: string;
}

// Session-level discovery caches (0ms on repeat calls)
let cachedGeminiDiscovered: { keySuffix: string; models: string[] } | null = null;
let cachedOpenRouterModels: string[] | null = null;
let cachedGroqModels: string[] | null = null;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FAST_PROVIDER_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

// ---------- 1. Google Gemini ----------

function scoreGeminiModel(id: string): number {
  const name = id.toLowerCase();
  if (
    /embed|tts|image|imagen|veo|audio|live|transcribe|robotics|computer|aqa|bison|gecko|learnlm|decision|omni|gemma|vision|nano/i.test(
      name
    )
  ) {
    return -1;
  }
  if (!name.startsWith('gemini-')) return -1;

  // Prioritize strongest models available on BOTH Free & Paid API tiers first!
  // (Paid-only models like carbon/neon/argon return 429 limit:0 on Free Tier keys)
  if (name.includes('gemini-4-hydrogen')) return 1000;
  if (name.includes('gemini-3.8-flash') && !name.includes('lite')) return 960;
  if (name.includes('gemini-3.6-flash') && !name.includes('lite')) return 930;
  if (name.includes('gemini-3.5-flash') && !name.includes('lite')) return 910;
  if (name.includes('gemini-3-flash') && !name.includes('lite')) return 890;
  if (name.includes('gemini-2.5-flash') && !name.includes('lite')) return 860;
  if (name.includes('gemini-4-neon')) return 750;
  if (name.includes('gemini-4-carbon')) return 740;
  if (name.includes('gemini-4-argon')) return 730;
  if (name.includes('gemini-3.1-pro')) return 720;
  if (name.includes('gemini-2.5-pro')) return 700;
  if (name.includes('gemini-2.0-flash') && !name.includes('lite')) return 550;
  if (name.includes('flash-lite')) return 300;
  if (name.includes('flash')) return 500;
  return 100;
}

export async function discoverGeminiModels(apiKey: string): Promise<{
  models: string[];
  error?: string;
}> {
  const keySuffix = apiKey.slice(-8);
  if (cachedGeminiDiscovered && cachedGeminiDiscovered.keySuffix === keySuffix) {
    return { models: cachedGeminiDiscovered.models };
  }

  try {
    const res = await fetchWithTimeout(
      `${GEMINI_API_BASE}?key=${encodeURIComponent(apiKey)}`,
      {},
      5000
    );
    const data = await res.json().catch(() => null);

    if (!res.ok) {
      return { models: [], error: data?.error?.message || `HTTP ${res.status}` };
    }

    const rawList: Array<{ name?: string; supportedGenerationMethods?: string[] }> =
      Array.isArray(data?.models) ? data.models : [];

    const ranked = rawList
      .filter(
        (m) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => m.name!.replace(/^models\//, ''))
      .map((id) => ({ id, score: scoreGeminiModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    const unique = Array.from(new Set(ranked));
    cachedGeminiDiscovered = { keySuffix, models: unique };
    return { models: unique };
  } catch (err) {
    return {
      models: [],
      error: err instanceof Error ? err.message : 'שגיאת רשת בבדיקת המפתח',
    };
  }
}

export async function callGeminiModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<ProviderCallResult> {
  const cleanModel = modelId.replace(/^models\//, '');
  const url = `${GEMINI_API_BASE}/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          maxOutputTokens: mode === 'letter' ? 8192 : 2048,
        },
      }),
    },
    GEMINI_TIMEOUT_MS
  );

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.candidates?.[0]?.content?.parts
    ?.filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
    .map((p: { text?: string }) => p.text ?? '')
    .join('');

  return { text: rawText ? sanitizeOutput(rawText) : undefined, status: response.status };
}

// ---------- 2. OpenRouter Free Models ----------

function scoreOpenRouterFreeModel(id: string): number {
  const name = id.toLowerCase();
  if (!name.endsWith(':free') && name !== 'openrouter/free') return -1;
  if (
    /vision|vl-|embed|image|audio|guard|whisper|coder|phi|tiny|mini|nano|[-:](1|2|3|4|7|8|9|12|14)b\b/i.test(
      name
    )
  ) {
    return -1;
  }

  if (name.includes('gemini-2.5-pro') || name.includes('gemini-2.5-flash')) return 1000;
  if (name.includes('deepseek-v3') || name.includes('deepseek-chat')) return 980;
  if (name.includes('llama-3.3-70b') || name.includes('llama-4-maverick')) return 950;
  if (name.includes('mistral-large') || name.includes('mistral-small')) return 900;
  if (name.includes('gemma-3-27b')) return 860;
  if (name.includes('deepseek-r1') && !name.includes('distill')) return 820;
  if (name.includes('qwen3-235b') || name.includes('qwen-2.5-72b')) return 800;
  if (name === 'openrouter/free') return 700;
  return -1;
}

export async function discoverOpenRouterModels(apiKey: string): Promise<string[]> {
  if (cachedOpenRouterModels) return cachedOpenRouterModels;
  try {
    const res = await fetchWithTimeout(
      `${OPENROUTER_API_BASE}/models`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
      5000
    );
    if (!res.ok) return [...STATIC_OPENROUTER_FREE];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreOpenRouterFreeModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    cachedOpenRouterModels = Array.from(
      new Set([...ranked.slice(0, 6), 'openrouter/free', ...STATIC_OPENROUTER_FREE])
    );
    return cachedOpenRouterModels;
  } catch {
    return [...STATIC_OPENROUTER_FREE];
  }
}

export async function callOpenRouterModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<ProviderCallResult> {
  const response = await fetchWithTimeout(`${OPENROUTER_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://letalya.app',
      'X-Title': 'Letalya',
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: mode === 'letter' ? 750 : 250,
      temperature: 0.7,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.choices?.[0]?.message?.content;
  const cleaned = rawText ? sanitizeOutput(rawText) : '';
  return {
    text: isValidHebrewOutput(cleaned, mode) ? cleaned : undefined,
    status: response.status,
  };
}

// ---------- 3. Groq ----------

function scoreGroqModel(id: string): number {
  const name = id.toLowerCase();
  if (/whisper|tts|guard|embed|distil|playai|orpheus|compound|qwen|8b|9b/i.test(name)) {
    return -1;
  }

  if (name.includes('llama-3.3-70b')) return 1000;
  if (name.includes('llama-4-maverick')) return 960;
  if (name.includes('kimi-k2')) return 920;
  if (name.includes('llama-4-scout')) return 860;
  if (name.includes('deepseek')) return 840;
  return -1;
}

export async function discoverGroqModels(apiKey: string): Promise<string[]> {
  if (cachedGroqModels) return cachedGroqModels;
  try {
    const res = await fetchWithTimeout(
      `${GROQ_API_BASE}/models`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
      5000
    );
    if (!res.ok) return [...STATIC_GROQ_MODELS];
    const data = await res.json().catch(() => null);
    const list: Array<{ id?: string }> = Array.isArray(data?.data) ? data.data : [];

    const ranked = list
      .map((m) => m.id || '')
      .map((id) => ({ id, score: scoreGroqModel(id) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    cachedGroqModels = Array.from(new Set([...ranked.slice(0, 5), ...STATIC_GROQ_MODELS]));
    return cachedGroqModels;
  } catch {
    return [...STATIC_GROQ_MODELS];
  }
}

export async function callGroqModel(
  modelId: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  mode: MessageMode
): Promise<ProviderCallResult> {
  const response = await fetchWithTimeout(`${GROQ_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: mode === 'letter' ? 750 : 250,
      temperature: 0.65,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  const rawText: string | undefined = data?.choices?.[0]?.message?.content;
  const cleaned = rawText ? sanitizeOutput(rawText) : '';
  return {
    text: isValidHebrewOutput(cleaned, mode) ? cleaned : undefined,
    status: response.status,
  };
}

// ---------- Connection Testers ----------

export async function testApiKeyConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return { ok: false, availableModels: [], error: 'לא הוזן מפתח Gemini' };

  const { models, error } = await discoverGeminiModels(cleanKey);
  if (error || models.length === 0) {
    return { ok: false, availableModels: [], error: error || 'המפתח לא החזיר מודלים זמינים' };
  }

  for (const modelId of models.slice(0, 5)) {
    const { text, status, errorMessage } = await callGeminiModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      saveDetectedModel(cleanKey, modelId);
      return { ok: true, bestModel: modelId, availableModels: models.slice(0, 6) };
    }
    if ((status === 401 || status === 400) && errorMessage && /api key/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: 'מפתח Gemini לא תקין' };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 6),
    error: 'המפתח תקין אבל המודלים במכסה מלאה כרגע',
  };
}

export async function testOpenRouterConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return { ok: false, availableModels: [], error: 'לא הוזן מפתח OpenRouter' };

  const models = await discoverOpenRouterModels(cleanKey);
  for (const modelId of models.slice(0, 4)) {
    const { text, status, errorMessage } = await callOpenRouterModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      return {
        ok: true,
        bestModel: `openrouter:${modelId}`,
        availableModels: models.slice(0, 5),
      };
    }
    if (status === 401 || status === 403) {
      return { ok: false, availableModels: [], error: 'מפתח OpenRouter לא תקין' };
    }
    if (errorMessage && /invalid|unauthorized/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: errorMessage };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 5),
    error: 'OpenRouter עמוס זמנית כרגע — נסה שוב בעוד דקה',
  };
}

export async function testGroqConnection(apiKey: string): Promise<ApiTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return { ok: false, availableModels: [], error: 'לא הוזן מפתח Groq' };

  const models = await discoverGroqModels(cleanKey);
  for (const modelId of models.slice(0, 4)) {
    const { text, status, errorMessage } = await callGroqModel(
      modelId,
      cleanKey,
      'ענה במילה אחת בעברית.',
      'אמור שלום',
      'pulse'
    );
    if (text) {
      return {
        ok: true,
        bestModel: `groq:${modelId}`,
        availableModels: models.slice(0, 5),
      };
    }
    if (status === 401 || status === 403) {
      return { ok: false, availableModels: [], error: 'מפתח Groq לא תקין' };
    }
    if (errorMessage && /invalid|unauthorized/i.test(errorMessage)) {
      return { ok: false, availableModels: [], error: errorMessage };
    }
  }

  return {
    ok: false,
    availableModels: models.slice(0, 5),
    error: 'לא הצלחנו להתחבר ל-Groq כרגע',
  };
}
