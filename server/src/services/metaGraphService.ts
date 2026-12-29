import type { MetaTokenTestResult } from '../../../shared/types.js';
import { normalizeHandle } from '../db/mappers.js';

const IG_GRAPH_BASE = 'https://graph.instagram.com/v22.0';
const IG_GRAPH_ROOT = 'https://graph.instagram.com';
const IG_OAUTH_AUTHORIZE = 'https://api.instagram.com/oauth/authorize';
const IG_OAUTH_TOKEN = 'https://api.instagram.com/oauth/access_token';
const FB_GRAPH_BASE = 'https://graph.facebook.com/v22.0';

export const IG_LOGIN_SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_insights',
] as const;

export function buildInstagramOAuthUrl(params: {
  appId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(IG_OAUTH_AUTHORIZE);
  url.searchParams.set('client_id', params.appId.trim());
  url.searchParams.set('redirect_uri', params.redirectUri.trim());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', IG_LOGIN_SCOPES.join(','));
  url.searchParams.set('state', params.state);
  return url.toString();
}

export async function exchangeInstagramOAuthCode(params: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<{
  ok: boolean;
  accessToken?: string;
  userId?: string;
  isLongLived?: boolean;
  expiresIn?: number;
  warnings: string[];
  error?: string;
}> {
  const warnings: string[] = [];
  const cleanCode = params.code.trim().replace(/#_$/, '');
  if (!cleanCode) {
    return { ok: false, warnings, error: 'Missing authorization code from Instagram OAuth.' };
  }

  try {
    const form = new URLSearchParams({
      client_id: params.appId.trim(),
      client_secret: params.appSecret.trim(),
      grant_type: 'authorization_code',
      redirect_uri: params.redirectUri.trim(),
      code: cleanCode,
    });

    const tokenRes = await fetch(IG_OAUTH_TOKEN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await tokenRes.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }

    if (!tokenRes.ok || typeof parsed.access_token !== 'string') {
      const nestedErrMsg =
        parsed.error &&
        typeof parsed.error === 'object' &&
        typeof (parsed.error as { message?: unknown }).message === 'string'
          ? String((parsed.error as { message?: unknown }).message)
          : '';
      const errMsg =
        (typeof parsed.error_message === 'string' && parsed.error_message) ||
        nestedErrMsg ||
        `Instagram OAuth token exchange failed (HTTP ${tokenRes.status}).`;
      return { ok: false, warnings, error: errMsg };
    }

    const shortLivedToken = parsed.access_token;
    const userId = parsed.user_id !== undefined ? String(parsed.user_id) : undefined;

    // Immediately upgrade 1-hour token to a 60-day long-lived Instagram token
    const longUrl = `${IG_GRAPH_ROOT}/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(
      params.appSecret.trim()
    )}&access_token=${encodeURIComponent(shortLivedToken)}`;
    const longRes = await graphGetJson<{ access_token?: string; expires_in?: number }>(longUrl);

    if (longRes.ok && longRes.data?.access_token) {
      return {
        ok: true,
        accessToken: longRes.data.access_token,
        userId,
        isLongLived: true,
        expiresIn: longRes.data.expires_in,
        warnings,
      };
    }

    warnings.push(
      `Connected with short-lived token (long-lived exchange warning: ${
        longRes.error || 'unavailable'
      }).`
    );
    return {
      ok: true,
      accessToken: shortLivedToken,
      userId,
      isLongLived: false,
      warnings,
    };
  } catch (err) {
    return {
      ok: false,
      warnings,
      error: err instanceof Error ? err.message : 'Network error exchanging Instagram OAuth code.',
    };
  }
}

export interface MetaProfilePayload {
  id: string;
  username: string;
  name: string;
  biography: string;
  followersCount: number;
  followingCount: number;
  mediaCount: number;
  profilePictureUrl: string | null;
}

export interface MetaReelPayload {
  igMediaId: string;
  permalink: string | null;
  thumbnailUrl: string | null;
  caption: string;
  hookText: string;
  postedAt: string;
  durationSec: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  avgWatchTimeMs: number;
}

interface GraphErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
  };
}

async function graphGetJson<T>(url: string): Promise<{ ok: boolean; data?: T; error?: string }> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }
    if (!res.ok) {
      const errObj = parsed as GraphErrorBody;
      const msg = errObj?.error?.message || `Meta Graph API returned HTTP ${res.status}`;
      return { ok: false, error: msg };
    }
    return { ok: true, data: parsed as T };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error calling Meta Graph API';
    return { ok: false, error: message };
  }
}

function extractFirstLineHook(caption: string): string {
  const clean = caption.trim();
  if (!clean) return 'Untitled Reel';
  const firstLine = clean.split(/\r?\n/)[0] || clean;
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
}

export async function testMetaToken(accessToken: string): Promise<MetaTokenTestResult> {
  const trimmed = accessToken.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Access token is empty.',
      guidance:
        'Paste an Instagram Professional (Creator/Business) User Access Token with instagram_business_basic and instagram_business_manage_insights scopes.',
    };
  }

  const fields = 'id,username,name,followers_count,media_count';
  const url = `${IG_GRAPH_BASE}/me?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(trimmed)}`;
  const res = await graphGetJson<{
    id?: string;
    username?: string;
    name?: string;
    followers_count?: number;
    media_count?: number;
  }>(url);

  if (!res.ok || !res.data?.id) {
    return {
      ok: false,
      error: res.error || 'Unable to verify token with Meta Instagram Graph API.',
      guidance:
        'Ensure your Instagram account is switched to Creator or Business mode and your Meta App token includes instagram_business_basic and instagram_business_manage_insights.',
    };
  }

  return {
    ok: true,
    account: {
      id: String(res.data.id),
      username: String(res.data.username || ''),
      name: res.data.name ? String(res.data.name) : undefined,
      followersCount:
        typeof res.data.followers_count === 'number' ? res.data.followers_count : undefined,
      mediaCount: typeof res.data.media_count === 'number' ? res.data.media_count : undefined,
    },
    guidance: 'Connected to official Meta Instagram Graph API v22.0.',
  };
}

interface RawIgMedia {
  id: string;
  caption?: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
  media_product_type?: string;
  thumbnail_url?: string;
  media_url?: string;
  like_count?: number;
  comments_count?: number;
}

interface RawInsightEntry {
  name: string;
  values?: Array<{ value?: number }>;
}

async function fetchMediaInsightsWithFallback(
  mediaId: string,
  accessToken: string
): Promise<Record<string, number>> {
  const fullMetrics = [
    'views',
    'reach',
    'saved',
    'shares',
    'likes',
    'comments',
    'total_interactions',
    'ig_reels_avg_watch_time',
    'ig_reels_video_view_total_time',
  ];

  const fallbackMetrics = ['reach', 'saved', 'shares', 'likes', 'comments', 'total_interactions'];

  const attempt = async (metrics: string[]): Promise<Record<string, number> | null> => {
    const url = `${IG_GRAPH_BASE}/${encodeURIComponent(mediaId)}/insights?metric=${encodeURIComponent(
      metrics.join(',')
    )}&access_token=${encodeURIComponent(accessToken)}`;
    const res = await graphGetJson<{ data?: RawInsightEntry[] }>(url);
    if (!res.ok || !res.data?.data) return null;
    const out: Record<string, number> = {};
    for (const entry of res.data.data) {
      const val = entry.values?.[0]?.value;
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[entry.name] = val;
      }
    }
    return out;
  };

  const full = await attempt(fullMetrics);
  if (full) return full;

  const basic = await attempt(fallbackMetrics);
  if (basic) return basic;

  return {};
}

export async function fetchOwnProfileAndReels(
  accessToken: string,
  igUserId?: string | null
): Promise<{
  ok: boolean;
  profile?: MetaProfilePayload;
  reels: MetaReelPayload[];
  warnings: string[];
  error?: string;
}> {
  const trimmed = accessToken.trim();
  const warnings: string[] = [];
  if (!trimmed) {
    return { ok: false, reels: [], warnings, error: 'Missing Meta access token.' };
  }

  const targetNode = igUserId && igUserId.trim() ? encodeURIComponent(igUserId.trim()) : 'me';
  const profileFields =
    'id,username,name,biography,followers_count,follows_count,media_count,profile_picture_url';
  const profileUrl = `${IG_GRAPH_BASE}/${targetNode}?fields=${encodeURIComponent(
    profileFields
  )}&access_token=${encodeURIComponent(trimmed)}`;

  const profileRes = await graphGetJson<{
    id?: string;
    username?: string;
    name?: string;
    biography?: string;
    followers_count?: number;
    follows_count?: number;
    media_count?: number;
    profile_picture_url?: string;
  }>(profileUrl);

  if (!profileRes.ok || !profileRes.data?.id) {
    return {
      ok: false,
      reels: [],
      warnings,
      error: profileRes.error || 'Could not load Instagram profile from Meta Graph API.',
    };
  }

  const p = profileRes.data;
  const profile: MetaProfilePayload = {
    id: String(p.id),
    username: normalizeHandle(String(p.username || 'creator')),
    name: String(p.name || p.username || 'Instagram Creator'),
    biography: String(p.biography || ''),
    followersCount: Number(p.followers_count || 0),
    followingCount: Number(p.follows_count || 0),
    mediaCount: Number(p.media_count || 0),
    profilePictureUrl: p.profile_picture_url ? String(p.profile_picture_url) : null,
  };

  const mediaFields =
    'id,caption,permalink,timestamp,media_type,media_product_type,thumbnail_url,media_url,like_count,comments_count';
  const mediaUrl = `${IG_GRAPH_BASE}/${encodeURIComponent(
    profile.id
  )}/media?fields=${encodeURIComponent(mediaFields)}&limit=15&access_token=${encodeURIComponent(
    trimmed
  )}`;

  const mediaRes = await graphGetJson<{ data?: RawIgMedia[] }>(mediaUrl);
  if (!mediaRes.ok) {
    warnings.push(`Profile loaded, but media list failed: ${mediaRes.error || 'unknown error'}`);
    return { ok: true, profile, reels: [], warnings };
  }

  const rawItems = mediaRes.data?.data || [];
  const reels: MetaReelPayload[] = [];
  let insightMissCount = 0;

  for (const item of rawItems) {
    const insights = await fetchMediaInsightsWithFallback(item.id, trimmed);
    if (Object.keys(insights).length === 0) {
      insightMissCount += 1;
    }
    const caption = String(item.caption || '');
    const views = Number(insights.views ?? insights.reach ?? 0);
    const reach = Number(insights.reach ?? views);
    const likes = Number(insights.likes ?? item.like_count ?? 0);
    const comments = Number(insights.comments ?? item.comments_count ?? 0);
    const saves = Number(insights.saved ?? 0);
    const shares = Number(insights.shares ?? 0);
    const avgWatchTimeMs = Number(insights.ig_reels_avg_watch_time ?? 0);

    reels.push({
      igMediaId: item.id,
      permalink: item.permalink ? String(item.permalink) : null,
      thumbnailUrl: item.thumbnail_url
        ? String(item.thumbnail_url)
        : item.media_url
          ? String(item.media_url)
          : null,
      caption,
      hookText: extractFirstLineHook(caption),
      postedAt: item.timestamp ? String(item.timestamp) : new Date().toISOString(),
      durationSec: 30,
      views,
      reach,
      likes,
      comments,
      saves,
      shares,
      avgWatchTimeMs,
    });
  }

  if (insightMissCount > 0) {
    warnings.push(
      `Private insights were unavailable on ${insightMissCount} media item(s); public likes/comments were used as fallback.`
    );
  }

  return { ok: true, profile, reels, warnings };
}

export async function fetchBusinessDiscoveryCompetitor(
  fbAccessToken: string,
  ownBusinessIgId: string,
  targetHandle: string
): Promise<{
  ok: boolean;
  profile?: MetaProfilePayload;
  reels: Array<{
    permalink: string | null;
    thumbnailUrl: string | null;
    caption: string;
    hookText: string;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    postedAt: string;
  }>;
  error?: string;
}> {
  const cleanHandle = normalizeHandle(targetHandle);
  if (!fbAccessToken.trim() || !ownBusinessIgId.trim() || !cleanHandle) {
    return {
      ok: false,
      reels: [],
      error: 'Facebook Access Token, Business IG Account ID, and target handle are required.',
    };
  }

  const fields = `business_discovery.username(${cleanHandle}){id,username,name,biography,followers_count,follows_count,media_count,profile_picture_url,media.limit(10){id,caption,permalink,timestamp,like_count,comments_count,media_type,media_product_type,thumbnail_url,media_url}}`;
  const url = `${FB_GRAPH_BASE}/${encodeURIComponent(
    ownBusinessIgId.trim()
  )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(fbAccessToken.trim())}`;

  const res = await graphGetJson<{
    business_discovery?: {
      id?: string;
      username?: string;
      name?: string;
      biography?: string;
      followers_count?: number;
      follows_count?: number;
      media_count?: number;
      profile_picture_url?: string;
      media?: { data?: RawIgMedia[] };
    };
  }>(url);

  const bd = res.data?.business_discovery;
  if (!res.ok || !bd) {
    return {
      ok: false,
      reels: [],
      error:
        res.error ||
        'Meta Business Discovery could not retrieve this account (target must be a Business/Creator account).',
    };
  }

  const profile: MetaProfilePayload = {
    id: String(bd.id || cleanHandle),
    username: normalizeHandle(String(bd.username || cleanHandle)),
    name: String(bd.name || bd.username || cleanHandle),
    biography: String(bd.biography || ''),
    followersCount: Number(bd.followers_count || 0),
    followingCount: Number(bd.follows_count || 0),
    mediaCount: Number(bd.media_count || 0),
    profilePictureUrl: bd.profile_picture_url ? String(bd.profile_picture_url) : null,
  };

  const rawMedia = bd.media?.data || [];
  const reels = rawMedia.map((m) => {
    const likes = Number(m.like_count || 0);
    const comments = Number(m.comments_count || 0);
    const estimatedViews = Math.max(likes * 14, 1000);
    const caption = String(m.caption || '');
    return {
      permalink: m.permalink ? String(m.permalink) : null,
      thumbnailUrl: m.thumbnail_url
        ? String(m.thumbnail_url)
        : m.media_url
          ? String(m.media_url)
          : null,
      caption,
      hookText: extractFirstLineHook(caption),
      views: estimatedViews,
      likes,
      comments,
      shares: Math.round(likes * 0.12),
      postedAt: m.timestamp ? String(m.timestamp) : new Date().toISOString(),
    };
  });

  return { ok: true, profile, reels };
}
