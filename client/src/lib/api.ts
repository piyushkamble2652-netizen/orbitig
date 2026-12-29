import type {
  Account,
  AgentReachDoctorStatus,
  AppSettingsPublic,
  AppSettingsUpdate,
  BrandDNA,
  Competitor,
  CompetitorReel,
  DraftCard,
  ExportWorkspacePayload,
  FetchSwipeUrlRequest,
  FetchSwipeUrlResponse,
  GenerateIdeasRequest,
  GenerateScriptRequest,
  HookLibraryItem,
  HubSummary,
  IngestAccountRequest,
  IngestAccountResult,
  IngestCompetitorRequest,
  IngestCompetitorResult,
  MetaOAuthExchangeRequest,
  MetaOAuthStartRequest,
  MetaOAuthStartResponse,
  MetaTokenTestResult,
  ReelIdea,
  ReelMetric,
  ScriptDoc,
  SwipeItem,
} from '@shared/types';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errObj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const msg =
      (errObj && typeof errObj.error === 'string' && errObj.error) ||
      (errObj && typeof errObj.message === 'string' && errObj.message) ||
      `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, parsed);
  }

  return parsed as T;
}

/**
 * Unwraps either a direct value or a single-key wrapper object (e.g. `{ accounts: [...] }`)
 * so client views stay resilient across REST envelope styles.
 */
function unwrap<T>(data: unknown, ...keys: string[]): T {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    for (const key of keys) {
      if (key in obj && obj[key] !== undefined) {
        return obj[key] as T;
      }
    }
  }
  return data as T;
}

export const api = {
  // Health
  health(): Promise<{ ok: boolean; status?: string }> {
    return request('/api/health');
  },

  // Accounts & Hub
  async listAccounts(): Promise<Account[]> {
    const data = await request<unknown>('/api/accounts');
    return unwrap<Account[]>(data, 'accounts', 'items');
  },

  ingestAccount(payload: IngestAccountRequest): Promise<IngestAccountResult> {
    return request<IngestAccountResult>('/api/accounts/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncAccount(accountId: string): Promise<IngestAccountResult> {
    return request<IngestAccountResult>(`/api/accounts/${encodeURIComponent(accountId)}/sync`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async deleteAccount(accountId: string): Promise<void> {
    await request<void>(`/api/accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
    });
  },

  getHub(accountId: string): Promise<HubSummary> {
    return request<HubSummary>(`/api/hub/${encodeURIComponent(accountId)}`);
  },

  // Brand DNA
  async getBrandDna(accountId: string): Promise<BrandDNA> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/brand-dna`);
    return unwrap<BrandDNA>(data, 'brandDna');
  },

  async updateBrandDna(accountId: string, payload: Partial<BrandDNA>): Promise<BrandDNA> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/brand-dna`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return unwrap<BrandDNA>(data, 'brandDna');
  },

  async autoAnalyzeBrandDna(accountId: string): Promise<BrandDNA> {
    const data = await request<unknown>(
      `/api/accounts/${encodeURIComponent(accountId)}/brand-dna/auto-analyze`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
    return unwrap<BrandDNA>(data, 'brandDna');
  },

  // Reels & Analytics
  async listReels(accountId: string): Promise<ReelMetric[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/reels`);
    return unwrap<ReelMetric[]>(data, 'reels', 'items');
  },

  async createReel(
    accountId: string,
    payload: Partial<Omit<ReelMetric, 'id' | 'accountId' | 'createdAt'>>
  ): Promise<ReelMetric> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/reels`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<ReelMetric>(data, 'reel');
  },

  async updateReel(reelId: string, payload: Partial<ReelMetric>): Promise<ReelMetric> {
    const data = await request<unknown>(`/api/reels/${encodeURIComponent(reelId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<ReelMetric>(data, 'reel');
  },

  async deleteReel(reelId: string): Promise<void> {
    await request<void>(`/api/reels/${encodeURIComponent(reelId)}`, {
      method: 'DELETE',
    });
  },

  // Competitors
  async listCompetitors(accountId: string): Promise<Competitor[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/competitors`);
    return unwrap<Competitor[]>(data, 'competitors', 'items');
  },

  ingestCompetitor(
    accountId: string,
    payload: IngestCompetitorRequest
  ): Promise<IngestCompetitorResult> {
    return request<IngestCompetitorResult>(
      `/api/accounts/${encodeURIComponent(accountId)}/competitors/ingest`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteCompetitor(competitorId: string): Promise<void> {
    await request<void>(`/api/competitors/${encodeURIComponent(competitorId)}`, {
      method: 'DELETE',
    });
  },

  async addCompetitorReel(
    competitorId: string,
    payload: Partial<Omit<CompetitorReel, 'id' | 'competitorId' | 'createdAt'>>
  ): Promise<CompetitorReel> {
    const data = await request<unknown>(
      `/api/competitors/${encodeURIComponent(competitorId)}/reels`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return unwrap<CompetitorReel>(data, 'reel', 'competitorReel');
  },

  // Swipe Vault
  async listSwipeItems(accountId: string): Promise<SwipeItem[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/swipe`);
    return unwrap<SwipeItem[]>(data, 'items', 'swipeItems');
  },

  fetchSwipeUrl(
    accountId: string,
    payload: FetchSwipeUrlRequest
  ): Promise<FetchSwipeUrlResponse> {
    return request<FetchSwipeUrlResponse>(
      `/api/accounts/${encodeURIComponent(accountId)}/swipe/fetch-url`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async createSwipeItem(
    accountId: string,
    payload: Partial<Omit<SwipeItem, 'id' | 'accountId' | 'createdAt'>>
  ): Promise<SwipeItem> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/swipe`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<SwipeItem>(data, 'item', 'swipeItem');
  },

  async updateSwipeItem(swipeId: string, payload: Partial<SwipeItem>): Promise<SwipeItem> {
    const data = await request<unknown>(`/api/swipe/${encodeURIComponent(swipeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<SwipeItem>(data, 'item', 'swipeItem');
  },

  async deleteSwipeItem(swipeId: string): Promise<void> {
    await request<void>(`/api/swipe/${encodeURIComponent(swipeId)}`, {
      method: 'DELETE',
    });
  },

  async remixSwipeToIdea(
    swipeId: string,
    payload?: { pillarName?: string; angle?: string }
  ): Promise<ReelIdea> {
    const data = await request<unknown>(`/api/swipe/${encodeURIComponent(swipeId)}/remix-idea`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
    return unwrap<ReelIdea>(data, 'idea');
  },

  // Reel Ideas
  async listIdeas(accountId: string): Promise<ReelIdea[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/ideas`);
    return unwrap<ReelIdea[]>(data, 'ideas', 'items');
  },

  async createIdea(
    accountId: string,
    payload: Partial<Omit<ReelIdea, 'id' | 'accountId' | 'createdAt' | 'updatedAt'>>
  ): Promise<ReelIdea> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/ideas`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<ReelIdea>(data, 'idea');
  },

  async generateIdeas(accountId: string, payload?: GenerateIdeasRequest): Promise<ReelIdea[]> {
    const data = await request<unknown>(
      `/api/accounts/${encodeURIComponent(accountId)}/ideas/generate`,
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }
    );
    return unwrap<ReelIdea[]>(data, 'ideas', 'items');
  },

  async updateIdea(ideaId: string, payload: Partial<ReelIdea>): Promise<ReelIdea> {
    const data = await request<unknown>(`/api/ideas/${encodeURIComponent(ideaId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<ReelIdea>(data, 'idea');
  },

  async deleteIdea(ideaId: string): Promise<void> {
    await request<void>(`/api/ideas/${encodeURIComponent(ideaId)}`, {
      method: 'DELETE',
    });
  },

  async promoteIdeaToScript(ideaId: string): Promise<ScriptDoc> {
    const data = await request<unknown>(`/api/ideas/${encodeURIComponent(ideaId)}/promote-script`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return unwrap<ScriptDoc>(data, 'script');
  },

  // Script Studio
  async listScripts(accountId: string): Promise<ScriptDoc[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/scripts`);
    return unwrap<ScriptDoc[]>(data, 'scripts', 'items');
  },

  async createScript(
    accountId: string,
    payload: Partial<Omit<ScriptDoc, 'id' | 'accountId' | 'createdAt' | 'updatedAt'>>
  ): Promise<ScriptDoc> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/scripts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<ScriptDoc>(data, 'script');
  },

  async generateScript(accountId: string, payload: GenerateScriptRequest): Promise<ScriptDoc> {
    const data = await request<unknown>(
      `/api/accounts/${encodeURIComponent(accountId)}/scripts/generate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return unwrap<ScriptDoc>(data, 'script');
  },

  async updateScript(scriptId: string, payload: Partial<ScriptDoc>): Promise<ScriptDoc> {
    const data = await request<unknown>(`/api/scripts/${encodeURIComponent(scriptId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<ScriptDoc>(data, 'script');
  },

  async deleteScript(scriptId: string): Promise<void> {
    await request<void>(`/api/scripts/${encodeURIComponent(scriptId)}`, {
      method: 'DELETE',
    });
  },

  async promoteScriptToDraft(scriptId: string): Promise<DraftCard> {
    const data = await request<unknown>(
      `/api/scripts/${encodeURIComponent(scriptId)}/promote-draft`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
    return unwrap<DraftCard>(data, 'draft');
  },

  // Drafts Pipeline
  async listDrafts(accountId: string): Promise<DraftCard[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/drafts`);
    return unwrap<DraftCard[]>(data, 'drafts', 'items');
  },

  async createDraft(
    accountId: string,
    payload: Partial<Omit<DraftCard, 'id' | 'accountId' | 'createdAt' | 'updatedAt'>>
  ): Promise<DraftCard> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/drafts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<DraftCard>(data, 'draft');
  },

  async updateDraft(draftId: string, payload: Partial<DraftCard>): Promise<DraftCard> {
    const data = await request<unknown>(`/api/drafts/${encodeURIComponent(draftId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<DraftCard>(data, 'draft');
  },

  async deleteDraft(draftId: string): Promise<void> {
    await request<void>(`/api/drafts/${encodeURIComponent(draftId)}`, {
      method: 'DELETE',
    });
  },

  // Hooks & Audio Library
  async listHooks(accountId: string): Promise<HookLibraryItem[]> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/hooks`);
    return unwrap<HookLibraryItem[]>(data, 'hooks', 'items');
  },

  async createHook(
    accountId: string,
    payload: Partial<Omit<HookLibraryItem, 'id' | 'accountId' | 'createdAt'>>
  ): Promise<HookLibraryItem> {
    const data = await request<unknown>(`/api/accounts/${encodeURIComponent(accountId)}/hooks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return unwrap<HookLibraryItem>(data, 'hook');
  },

  async updateHook(hookId: string, payload: Partial<HookLibraryItem>): Promise<HookLibraryItem> {
    const data = await request<unknown>(`/api/hooks/${encodeURIComponent(hookId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return unwrap<HookLibraryItem>(data, 'hook');
  },

  async deleteHook(hookId: string): Promise<void> {
    await request<void>(`/api/hooks/${encodeURIComponent(hookId)}`, {
      method: 'DELETE',
    });
  },

  // Settings, Integrations & Export
  async getSettings(): Promise<AppSettingsPublic> {
    const data = await request<unknown>('/api/settings');
    return unwrap<AppSettingsPublic>(data, 'settings');
  },

  async updateSettings(payload: AppSettingsUpdate): Promise<AppSettingsPublic> {
    const data = await request<unknown>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return unwrap<AppSettingsPublic>(data, 'settings');
  },

  getAgentReachDoctor(): Promise<AgentReachDoctorStatus> {
    return request<AgentReachDoctorStatus>('/api/integrations/agent-reach/doctor');
  },

  testMetaToken(payload?: { accessToken?: string }): Promise<MetaTokenTestResult> {
    return request<MetaTokenTestResult>('/api/integrations/meta/test', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  startMetaOAuth(payload?: MetaOAuthStartRequest): Promise<MetaOAuthStartResponse> {
    return request<MetaOAuthStartResponse>('/api/integrations/meta/oauth/start', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  exchangeMetaOAuthCode(payload: MetaOAuthExchangeRequest): Promise<IngestAccountResult> {
    return request<IngestAccountResult>('/api/integrations/meta/oauth/exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  exportWorkspace(accountId: string): Promise<ExportWorkspacePayload> {
    return request<ExportWorkspacePayload>(
      `/api/accounts/${encodeURIComponent(accountId)}/export`
    );
  },
};
