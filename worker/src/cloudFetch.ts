import type { SwipeMetricsSnapshot, SwipePlatform } from '../../shared/types.js';
import { normalizeHandle } from '../../server/src/db/mappers.js';

const HANDLE_REGEX = /^[a-zA-Z0-9._]{1,30}$/;
const MAX_BODY_BYTES = 256 * 1024; // 256 KB strict cap to protect Worker memory

export function parseSafeHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function detectPlatform(url: URL): SwipePlatform {
  const host = url.hostname.toLowerCase();
  if (host.includes('instagram.com') || host.includes('instagr.am')) return 'instagram';
  if (host.includes('youtube.com') || host.includes('youtu.be')) return 'youtube';
  if (host.includes('tiktok.com')) return 'tiktok';
  if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) return 'x';
  if (host.includes('reddit.com') || host.includes('redd.it')) return 'reddit';
  return 'web';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, propertyOrName: string): string | null {
  const escaped = propertyOrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const pattern2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const m = html.match(pattern1) || html.match(pattern2);
  return m?.[1] ? decodeHtmlEntities(m[1]) : null;
}

function deriveHook(text: string, fallbackTitle: string): string {
  const clean = text.trim() || fallbackTitle.trim();
  if (!clean) return 'Saved Reference Hook';
  const firstSentence = clean.split(/(?<=[.!?])\s+|\r?\n/)[0] || clean;
  return firstSentence.length > 130 ? `${firstSentence.slice(0, 127)}...` : firstSentence;
}

function toNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val === 'string') {
    const clean = val.replace(/,/g, '').trim().toUpperCase();
    const num = parseFloat(clean);
    if (!Number.isFinite(num)) return 0;
    if (clean.endsWith('M')) return Math.round(num * 1_000_000);
    if (clean.endsWith('K')) return Math.round(num * 1_000);
    if (clean.endsWith('B')) return Math.round(num * 1_000_000_000);
    return Math.round(num);
  }
  return 0;
}

async function readBoundedText(res: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let result = '';

  try {
    while (totalBytes < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - totalBytes;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      result += decoder.decode(slice, { stream: true });
      totalBytes += slice.byteLength;
      if (totalBytes >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    result += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return result;
}

export interface CloudSwipePayload {
  sourceUrl: string;
  platform: SwipePlatform;
  authorHandle: string;
  title: string;
  captionOrTranscript: string;
  hookExtracted: string;
  formatTag: string;
  thumbnailUrl: string | null;
  metricsSnapshot: SwipeMetricsSnapshot;
}

export async function fetchSwipeUrlCloud(rawUrl: string): Promise<{
  ok: boolean;
  fetchedVia: 'oembed' | 'manual';
  item: CloudSwipePayload;
  warning?: string;
}> {
  const parsedUrl = parseSafeHttpUrl(rawUrl);
  if (!parsedUrl) {
    throw new Error('Invalid URL: only public http:// and https:// URLs are supported.');
  }

  const urlStr = parsedUrl.toString();
  const platform = detectPlatform(parsedUrl);

  // 1. YouTube oEmbed
  if (platform === 'youtube') {
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(urlStr)}&format=json`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (res.ok) {
        const text = await readBoundedText(res, 64 * 1024);
        const json = JSON.parse(text) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        const title = String(json.title || 'YouTube Reference');
        return {
          ok: true,
          fetchedVia: 'oembed',
          item: {
            sourceUrl: urlStr,
            platform,
            authorHandle: json.author_name ? String(json.author_name) : '',
            title,
            captionOrTranscript: title,
            hookExtracted: deriveHook(title, title),
            formatTag: 'YouTube Breakdown',
            thumbnailUrl: json.thumbnail_url ? String(json.thumbnail_url) : null,
            metricsSnapshot: {},
          },
        };
      }
    } catch {
      // fall through to generic OG probe
    }
  }

  // 2. Reddit public JSON
  if (platform === 'reddit') {
    try {
      const cleanPath = parsedUrl.pathname.replace(/\/$/, '');
      const jsonUrl = `${parsedUrl.origin}${cleanPath}.json`;
      const res = await fetch(jsonUrl, {
        headers: { 'User-Agent': 'OrbitIG-Cloud/1.0 (+https://orbitig.axiom-co.workers.dev)' },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const text = await readBoundedText(res, MAX_BODY_BYTES);
        const json = JSON.parse(text) as Array<{
          data?: { children?: Array<{ data?: Record<string, unknown> }> };
        }>;
        const post = json?.[0]?.data?.children?.[0]?.data;
        if (post) {
          const title = String(post.title || 'Reddit Discussion');
          const selftext = String(post.selftext || '');
          const author = post.author ? `u/${String(post.author)}` : '';
          return {
            ok: true,
            fetchedVia: 'oembed',
            item: {
              sourceUrl: urlStr,
              platform,
              authorHandle: author,
              title,
              captionOrTranscript: (selftext || title).slice(0, 2500),
              hookExtracted: deriveHook(title, title),
              formatTag: 'Audience Pain Point',
              thumbnailUrl:
                typeof post.thumbnail === 'string' && post.thumbnail.startsWith('http')
                  ? post.thumbnail
                  : null,
              metricsSnapshot: {
                likes: typeof post.ups === 'number' ? post.ups : undefined,
                comments: typeof post.num_comments === 'number' ? post.num_comments : undefined,
              },
            },
          };
        }
      }
    } catch {
      // fall through to generic OG probe
    }
  }

  // 3. Instagram public oEmbed best-effort (before HTML OG)
  if (platform === 'instagram') {
    try {
      const oembedRes = await fetch(
        `https://api.instagram.com/oembed/?url=${encodeURIComponent(urlStr)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (oembedRes.ok) {
        const text = await readBoundedText(oembedRes, 64 * 1024);
        const json = JSON.parse(text) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (json.title || json.author_name) {
          const title = String(json.title || `Instagram post by @${json.author_name || 'creator'}`);
          return {
            ok: true,
            fetchedVia: 'oembed',
            item: {
              sourceUrl: urlStr,
              platform,
              authorHandle: json.author_name
                ? json.author_name.startsWith('@')
                  ? json.author_name
                  : `@${json.author_name}`
                : '',
              title: title.slice(0, 140),
              captionOrTranscript: title.slice(0, 2500),
              hookExtracted: deriveHook(title, title),
              formatTag: 'Instagram Reel',
              thumbnailUrl: json.thumbnail_url ? String(json.thumbnail_url) : null,
              metricsSnapshot: {},
            },
          };
        }
      }
    } catch {
      // fall through to OpenGraph
    }
  }

  // 4. Generic HTML <title> & OpenGraph extraction (bounded <= 256KB)
  try {
    const res = await fetch(urlStr, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await readBoundedText(res, MAX_BODY_BYTES);
      const ogTitle =
        extractMetaContent(html, 'og:title') ||
        extractMetaContent(html, 'twitter:title') ||
        decodeHtmlEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '');
      const ogDesc =
        extractMetaContent(html, 'og:description') ||
        extractMetaContent(html, 'description') ||
        extractMetaContent(html, 'twitter:description') ||
        '';
      const ogImage =
        extractMetaContent(html, 'og:image') || extractMetaContent(html, 'twitter:image');

      if (ogTitle || ogDesc) {
        const title = ogTitle || parsedUrl.hostname;
        return {
          ok: true,
          fetchedVia: 'oembed',
          item: {
            sourceUrl: urlStr,
            platform,
            authorHandle: parsedUrl.pathname.split('/').filter(Boolean)[0] || parsedUrl.hostname,
            title: title.slice(0, 160),
            captionOrTranscript: (ogDesc || title).slice(0, 2500),
            hookExtracted: deriveHook(ogDesc || title, title),
            formatTag: platform === 'instagram' ? 'Instagram Reel' : 'Web Reference',
            thumbnailUrl: ogImage,
            metricsSnapshot: {},
          },
          warning:
            platform === 'instagram'
              ? 'Extracted public OpenGraph metadata via Cloud Web Fetcher. Paste caption/transcript manually for full breakdown.'
              : undefined,
        };
      }
    }
  } catch {
    // Graceful fallback below
  }

  const slug = parsedUrl.pathname.split('/').filter(Boolean).slice(-1)[0] || parsedUrl.hostname;
  return {
    ok: true,
    fetchedVia: 'manual',
    item: {
      sourceUrl: urlStr,
      platform,
      authorHandle: parsedUrl.hostname,
      title: `Saved ${platform.toUpperCase()} Reference (${slug})`,
      captionOrTranscript: '',
      hookExtracted: 'Paste or edit the winning hook from this reference.',
      formatTag: 'Reference',
      thumbnailUrl: null,
      metricsSnapshot: {},
    },
    warning:
      'Target site blocked anonymous metadata fetch; saved bookmark shell so you can paste caption/hook notes manually.',
  };
}

export async function probeInstagramCompetitorCloud(rawHandle: string): Promise<{
  ok: boolean;
  guidance: string;
  profile?: {
    handle: string;
    displayName: string;
    bio: string;
    followersCount: number;
    followingCount: number;
    mediaCount: number;
    avatarUrl: string | null;
  };
}> {
  const handle = normalizeHandle(rawHandle);
  if (!HANDLE_REGEX.test(handle)) {
    return {
      ok: false,
      guidance: 'Instagram handle must contain 1–30 letters, numbers, dots, or underscores.',
    };
  }

  try {
    const res = await fetch(`https://www.instagram.com/${handle}/`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await readBoundedText(res, 128 * 1024);
      const ogDesc = extractMetaContent(html, 'og:description') || '';
      const ogTitle = extractMetaContent(html, 'og:title') || '';
      const ogImage = extractMetaContent(html, 'og:image');

      const followersMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Followers/i);
      const followingMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Following/i);
      const postsMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Posts/i);

      if (ogTitle && !/login/i.test(ogTitle) && (followersMatch || ogDesc.length > 20)) {
        return {
          ok: true,
          guidance: 'Fetched public Instagram profile metadata via Cloud Web Fetcher.',
          profile: {
            handle,
            displayName: ogTitle.split('(')[0]?.trim() || handle,
            bio: ogDesc,
            followersCount: toNumber(followersMatch?.[1]),
            followingCount: toNumber(followingMatch?.[1]),
            mediaCount: toNumber(postsMatch?.[1]),
            avatarUrl: ogImage,
          },
        };
      }
    }
  } catch {
    // Graceful fallback
  }

  return {
    ok: false,
    guidance:
      'Instagram returned a login wall to anonymous cloud fetch. Saved competitor profile manually — connect Meta Business Discovery in Settings for automated competitor Reel metrics.',
  };
}
