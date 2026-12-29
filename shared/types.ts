export type BranchId =
  | 'brand-dna'
  | 'analytics'
  | 'competitors'
  | 'swipe-vault'
  | 'ideas'
  | 'scripts'
  | 'drafts'
  | 'calendar-hooks';

export type DataSource = 'meta_api' | 'agent_reach' | 'manual' | 'demo';

export type AiProvider = 'heuristic' | 'gemini' | 'openai' | 'anthropic';

export interface Account {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  followersCount: number;
  followingCount: number;
  mediaCount: number;
  dataSource: DataSource;
  metaIgUserId: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentPillar {
  id: string;
  name: string;
  description: string;
  targetPercent: number;
  color: string;
  exampleTopics: string[];
}

export interface BrandDNA {
  accountId: string;
  niche: string;
  subNiche: string;
  targetAudience: string;
  toneOfVoice: string;
  valueProposition: string;
  contentPillars: ContentPillar[];
  topHashtags: string[];
  hookPatterns: string[];
  visualStyleNotes: string;
  postingCadenceTarget: number;
  aiConfidence: number;
  analysisSource: 'heuristic' | 'gemini' | 'openai' | 'anthropic' | 'manual';
  updatedAt: string;
}

export interface ReelMetric {
  id: string;
  accountId: string;
  igMediaId: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  caption: string;
  hookText: string;
  pillarName: string | null;
  postedAt: string;
  durationSec: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  avgWatchTimeMs: number;
  engagementRate: number;
  saveRate: number;
  shareRate: number;
  outlierScore: number;
  isOutlier: boolean;
  createdAt: string;
}

export interface CompetitorReel {
  id: string;
  competitorId: string;
  permalink: string | null;
  thumbnailUrl: string | null;
  caption: string;
  hookText: string;
  formatTag: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  outlierScore: number;
  postedAt: string;
  createdAt: string;
}

export interface Competitor {
  id: string;
  accountId: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  followersCount: number;
  avgViews: number;
  engagementRate: number;
  nicheOverlap: string;
  notes: string;
  dataSource: DataSource;
  lastSyncedAt: string | null;
  createdAt: string;
  reels: CompetitorReel[];
}

export type SwipePlatform =
  | 'instagram'
  | 'youtube'
  | 'tiktok'
  | 'x'
  | 'reddit'
  | 'web'
  | 'other';

export interface SwipeMetricsSnapshot {
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
}

export interface SwipeItem {
  id: string;
  accountId: string;
  sourceUrl: string;
  platform: SwipePlatform;
  authorHandle: string;
  title: string;
  captionOrTranscript: string;
  hookExtracted: string;
  formatTag: string;
  pillarTag: string;
  thumbnailUrl: string | null;
  metricsSnapshot: SwipeMetricsSnapshot;
  notes: string;
  tags: string[];
  fetchedVia: 'agent_reach' | 'oembed' | 'manual' | 'demo';
  createdAt: string;
}

export type IdeaStatus = 'backlog' | 'shortlisted' | 'scripted' | 'archived';

export interface ReelIdea {
  id: string;
  accountId: string;
  title: string;
  hook: string;
  angle: string;
  pillarName: string;
  format: string;
  priority: 'low' | 'medium' | 'high';
  effort: 'low' | 'medium' | 'high';
  potentialScore: number;
  status: IdeaStatus;
  sourceSwipeId: string | null;
  sourceCompetitorReelId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ScriptStatus = 'draft' | 'review' | 'approved' | 'promoted';

export interface ScriptDoc {
  id: string;
  accountId: string;
  ideaId: string | null;
  title: string;
  pillarName: string;
  hook0to3s: string;
  retentionBody: string;
  visualBrollNotes: string;
  onScreenText: string;
  cta: string;
  captionDraft: string;
  hashtags: string[];
  audioIdea: string;
  estimatedDurationSec: number;
  status: ScriptStatus;
  createdAt: string;
  updatedAt: string;
}

export type DraftStage =
  | 'idea'
  | 'scripted'
  | 'filming'
  | 'editing'
  | 'ready'
  | 'posted';

export interface DraftChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface DraftCard {
  id: string;
  accountId: string;
  scriptId: string | null;
  title: string;
  pillarName: string;
  stage: DraftStage;
  scheduledDate: string | null;
  scheduledTime: string | null;
  hookPreview: string;
  caption: string;
  audioTrack: string;
  filmingLocation: string;
  checklist: DraftChecklistItem[];
  notes: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type HookCategory = 'hook' | 'cta' | 'audio' | 'format';

export interface HookLibraryItem {
  id: string;
  accountId: string;
  category: HookCategory;
  text: string;
  templateFormula: string;
  pillarName: string;
  performanceTag: 'viral' | 'high-save' | 'high-share' | 'tested' | 'experimental';
  usageCount: number;
  isFavorite: boolean;
  notes: string;
  createdAt: string;
}

export interface AppSettingsPublic {
  aiProvider: AiProvider;
  aiModel: string;
  hasGeminiApiKey: boolean;
  geminiApiKeyMasked: string | null;
  hasOpenaiApiKey: boolean;
  openaiApiKeyMasked: string | null;
  hasAnthropicApiKey: boolean;
  anthropicApiKeyMasked: string | null;
  hasMetaAccessToken: boolean;
  metaAccessTokenMasked: string | null;
  metaIgUserId: string | null;
  metaBusinessAccountId: string | null;
  metaAppId: string | null;
  hasMetaAppSecret: boolean;
  metaAppSecretMasked: string | null;
  metaRedirectUri: string | null;
  agentReachPath: string | null;
  theme: 'dark' | 'light' | 'system';
  updatedAt: string;
}

export interface AppSettingsUpdate {
  aiProvider?: AiProvider;
  aiModel?: string;
  geminiApiKey?: string | null;
  openaiApiKey?: string | null;
  anthropicApiKey?: string | null;
  metaAccessToken?: string | null;
  metaIgUserId?: string | null;
  metaBusinessAccountId?: string | null;
  metaAppId?: string | null;
  metaAppSecret?: string | null;
  metaRedirectUri?: string | null;
  agentReachPath?: string | null;
  theme?: 'dark' | 'light' | 'system';
}

export interface MetaOAuthStartRequest {
  metaAppId?: string;
  metaAppSecret?: string;
  metaRedirectUri?: string;
}

export interface MetaOAuthStartResponse {
  ok: boolean;
  authorizeUrl?: string;
  redirectUri?: string;
  error?: string;
}

export interface MetaOAuthExchangeRequest {
  code: string;
  redirectUri?: string;
}

export interface BranchKpiBadge {
  branchId: BranchId;
  label: string;
  primaryMetric: string;
  secondaryMetric: string;
  status: 'healthy' | 'attention' | 'empty';
  count: number;
}

export interface HubStats {
  totalReels: number;
  avgViews: number;
  avgEngagementRate: number;
  avgSaveRate: number;
  outlierCount: number;
  competitorsCount: number;
  swipeCount: number;
  ideasCount: number;
  scriptsCount: number;
  draftsCount: number;
  scheduledCount: number;
  hooksCount: number;
  weeklyTarget: number;
  scheduledThisWeek: number;
}

export interface HubSummary {
  account: Account;
  brandDna: BrandDNA;
  stats: HubStats;
  branches: Record<BranchId, BranchKpiBadge>;
}

export interface IngestAccountRequest {
  handle?: string;
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  followersCount?: number;
  followingCount?: number;
  mediaCount?: number;
  sampleCaptions?: string[];
  mode?: 'auto' | 'meta_api' | 'agent_reach' | 'manual';
  metaAccessToken?: string;
  metaIgUserId?: string;
}

export interface IngestAccountResult {
  account: Account;
  brandDna: BrandDNA;
  reelsImported: number;
  sourceUsed: DataSource;
  warnings: string[];
}

export interface IngestCompetitorRequest {
  handle: string;
  displayName?: string;
  bio?: string;
  followersCount?: number;
  avgViews?: number;
  engagementRate?: number;
  nicheOverlap?: string;
  notes?: string;
  mode?: 'auto' | 'meta_api' | 'agent_reach' | 'manual';
}

export interface IngestCompetitorResult {
  competitor: Competitor;
  reelsImported: number;
  sourceUsed: DataSource;
  warnings: string[];
}

export interface FetchSwipeUrlRequest {
  url: string;
  pillarTag?: string;
  notes?: string;
  tags?: string[];
}

export interface FetchSwipeUrlResponse {
  ok: boolean;
  fetchedVia: 'agent_reach' | 'oembed' | 'manual';
  item: SwipeItem;
  warning?: string;
}

export interface GenerateIdeasRequest {
  count?: number;
  pillarName?: string;
  topicFocus?: string;
  includeOutliers?: boolean;
}

export interface GenerateScriptRequest {
  ideaId?: string;
  title?: string;
  hook?: string;
  pillarName?: string;
  tone?: string;
  durationSec?: number;
  action?: 'generate' | 'tighten_hook';
  existingScriptId?: string;
}

export interface AgentReachChannelStatus {
  channel: string;
  status: 'ready' | 'needs_config' | 'unavailable';
  detail: string;
}

export interface AgentReachDoctorStatus {
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  checkedAt: string;
  channels: AgentReachChannelStatus[];
  rawOutput: string;
  guidance: string;
}

export interface MetaTokenTestResult {
  ok: boolean;
  account?: {
    id: string;
    username: string;
    name?: string;
    followersCount?: number;
    mediaCount?: number;
  };
  error?: string;
  guidance: string;
}

export interface ExportWorkspacePayload {
  exportedAt: string;
  version: string;
  account: Account;
  brandDna: BrandDNA;
  reels: ReelMetric[];
  competitors: Competitor[];
  swipeItems: SwipeItem[];
  ideas: ReelIdea[];
  scripts: ScriptDoc[];
  drafts: DraftCard[];
  hooks: HookLibraryItem[];
}
