import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AgentReachChannelStatus,
  AgentReachDoctorStatus,
  SwipeMetricsSnapshot,
  SwipePlatform,
} from '../../../shared/types.js';
import { normalizeHandle, nowIso } from '../db/mappers.js';

const execFileAsync = promisify(execFile);

const HANDLE_REGEX = /^[a-zA-Z0-9._]{1,30}$/;

export function parseSafeHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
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

async function execSafe(
  file: string,
  args: string[],
  timeoutMs = 15000
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number | null }> {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, stdout: String(stdout || ''), stderr: String(stderr || ''), code: 0 };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; code?: number | string; message?: string };
    return {
      ok: false,
      stdout: String(e.stdout || ''),
      stderr: String(e.stderr || e.message || ''),
      code: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

export async function resolveAgentReachExecutable(customPath?: string | null): Promise<string | null> {
  const candidates: string[] = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim());
  }
  const home = os.homedir();
  candidates.push(
    path.join(home, '.local', 'bin', 'agent-reach.exe'),
    path.join(home, '.local', 'bin', 'agent-reach')
  );

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // ignore invalid path
    }
  }

  // Probe PATH safely using where.exe on Windows or which on POSIX
  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  const found = await execSafe(finder, ['agent-reach'], 4000);
  if (found.ok && found.stdout.trim()) {
    const firstLine = found.stdout.trim().split(/\r?\n/)[0]?.trim();
    if (firstLine && fs.existsSync(firstLine)) {
      return firstLine;
    }
  }
  return null;
}

function mapDoctorChannelStatus(
  statusRaw: string,
  okFlag?: unknown
): AgentReachChannelStatus['status'] {
  const s = statusRaw.trim().toLowerCase();
  if (s === 'ready' || s === 'ok' || s === 'verified' || okFlag === true) {
    return 'ready';
  }
  if (
    s === 'unverified' ||
    s === 'needs_setup' ||
    s === 'needs_login' ||
    s === 'needs_config' ||
    s.includes('login') ||
    s.includes('setup') ||
    s.includes('cookie') ||
    s.includes('config') ||
    s.includes('warn')
  ) {
    return 'needs_config';
  }
  if (
    s === 'not_added' ||
    s === 'broken' ||
    s === 'unavailable' ||
    s === 'error' ||
    s === 'missing'
  ) {
    return 'unavailable';
  }
  return 'needs_config';
}

export function parseDoctorOutput(raw: string): {
  channels: AgentReachChannelStatus[];
  version: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { channels: [], version: null };

  // Agent-Reach v1.6+ outputs JSON by default:
  // { schema_version: 1, ok: true, action: "doctor", result: { version: "1.6.3", channels: [...] } }
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  const looksJson =
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    (firstBrace >= 0 && trimmed.lastIndexOf('}') > firstBrace);

  if (looksJson) {
    const candidateJson =
      trimmed.startsWith('{') || trimmed.startsWith('[')
        ? trimmed
        : trimmed.slice(
            firstBracket >= 0 && (firstBrace < 0 || firstBracket < firstBrace)
              ? firstBracket
              : firstBrace
          );

    try {
      const parsed = JSON.parse(candidateJson) as Record<string, unknown> | unknown[];
      const rootObj =
        !Array.isArray(parsed) && parsed && typeof parsed === 'object' ? parsed : null;
      const resultObj =
        rootObj && rootObj.result && typeof rootObj.result === 'object'
          ? (rootObj.result as Record<string, unknown>)
          : null;

      const version =
        (resultObj && typeof resultObj.version === 'string' && resultObj.version) ||
        (rootObj && typeof rootObj.version === 'string' && rootObj.version) ||
        null;

      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : resultObj && Array.isArray(resultObj.channels)
          ? resultObj.channels
          : rootObj && Array.isArray(rootObj.channels)
            ? rootObj.channels
            : [];

      const mapped: AgentReachChannelStatus[] = [];
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Record<string, unknown>;
        const channel = String(obj.channel || obj.name || obj.platform || '').trim();
        if (!channel) continue;

        const statusRaw = String(obj.status || '');
        const status = mapDoctorChannelStatus(statusRaw, obj.ok);

        const problems = Array.isArray(obj.problems)
          ? obj.problems
              .map((p) => (typeof p === 'string' ? p.trim() : ''))
              .filter(Boolean)
          : [];
        const hint = typeof obj.hint === 'string' ? obj.hint.trim() : '';
        const explicitDetail =
          typeof obj.detail === 'string'
            ? obj.detail.trim()
            : typeof obj.message === 'string'
              ? obj.message.trim()
              : typeof obj.note === 'string'
                ? obj.note.trim()
                : '';

        const detailParts: string[] = [];
        if (problems.length > 0) detailParts.push(problems.join('; '));
        if (explicitDetail) detailParts.push(explicitDetail);
        if (hint && !detailParts.some((d) => d.includes(hint))) {
          detailParts.push(hint);
        }

        const detail = detailParts.join(' · ') || statusRaw || 'Checked';

        mapped.push({
          channel,
          status,
          detail,
        });
      }

      // Valid JSON envelope parsed cleanly — do not fall through to line regex
      return { channels: mapped, version };
    } catch {
      // Fall through to text parser if not valid JSON
    }
  }

  // Fallback parser for `--text` output
  const channels: AgentReachChannelStatus[] = [];
  const lines = trimmed.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('{') || line.startsWith('[')) continue;

    const isReady = /✅|✔|\[ok\]|\[ready\]|\bready\b|\bavailable\b|\binstalled\b/i.test(line);
    const isWarn = /⚠️|⚠|\[warn\]|cookie|config|login|token|optional|setup|unverified/i.test(line);
    const isFail = /❌|✖|\[fail\]|\[missing\]|not installed|not_added|unavailable|broken|error/i.test(
      line
    );

    if (!isReady && !isWarn && !isFail) continue;

    const cleaned = line.replace(/^[✅✔⚠️⚠❌✖•\-\*\s]+/, '').trim();
    const sepIdx = cleaned.search(/[:—\-–]/);
    const channel = (sepIdx > 0 ? cleaned.slice(0, sepIdx) : cleaned.split(/\s+/)[0] || '').trim();
    const detail = (sepIdx > 0 ? cleaned.slice(sepIdx + 1) : cleaned).trim();

    if (!channel || channel.length > 40 || channel.includes('"') || channel.includes('{')) continue;

    channels.push({
      channel,
      status: isFail ? 'unavailable' : isWarn && !isReady ? 'needs_config' : 'ready',
      detail: detail || line,
    });
  }

  return { channels, version: null };
}

export async function checkDoctor(customPath?: string | null): Promise<AgentReachDoctorStatus> {
  const checkedAt = nowIso();
  const exePath = await resolveAgentReachExecutable(customPath);

  if (!exePath) {
    return {
      installed: false,
      executablePath: null,
      version: null,
      checkedAt,
      channels: [
        {
          channel: 'instagram',
          status: 'unavailable',
          detail: 'Install Agent-Reach, then run `agent-reach add instagram` and `agent-reach login instagram`.',
        },
        {
          channel: 'youtube',
          status: 'ready',
          detail: 'Public oEmbed + OpenGraph fallback is active locally even without Agent-Reach.',
        },
        {
          channel: 'reddit',
          status: 'ready',
          detail: 'Public JSON & OpenGraph metadata fallback active locally.',
        },
        {
          channel: 'web',
          status: 'ready',
          detail: 'Public OpenGraph metadata fallback active locally.',
        },
      ],
      rawOutput: 'agent-reach executable not found in %USERPROFILE%\\.local\\bin or PATH.',
      guidance:
        'Install Astral uv (https://astral.sh/uv), then run: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip && agent-reach setup. To enable Instagram, run `agent-reach add instagram` and optionally `agent-reach login instagram` with a dedicated burner account.',
    };
  }

  // Agent-Reach v1.6+ outputs structured JSON by default on `agent-reach doctor` (no --json flag).
  const docRes = await execSafe(exePath, ['doctor'], 15000);
  const rawStdout = docRes.stdout.trim();
  const combinedRaw = [rawStdout, docRes.stderr.trim()].filter(Boolean).join('\n').trim();
  const parsed = parseDoctorOutput(rawStdout || combinedRaw);

  let version = parsed.version;
  if (!version) {
    const verRes = await execSafe(exePath, ['--version'], 5000);
    if (verRes.ok && verRes.stdout.trim()) {
      version = verRes.stdout.trim().split(/\r?\n/)[0] || null;
    }
  }

  const igChannel = parsed.channels.find((c) => c.channel.toLowerCase() === 'instagram');
  const igGuidance =
    igChannel?.status === 'ready'
      ? 'Instagram channel is ready in Agent-Reach. Connect official Meta Instagram Graph API in Settings for private Reel Insights (saves, shares, avg watch time).'
      : igChannel?.status === 'needs_config'
        ? 'Instagram channel is added! To read authenticated profiles/posts, run `agent-reach login instagram` with an optional burner account — or connect official Meta Instagram Graph API in Settings for private Insights.'
        : 'Agent-Reach is installed locally. Run `agent-reach add instagram` and optionally `agent-reach login instagram` (burner account) to enable Instagram scraping, or connect official Meta Instagram Graph API in Settings.';

  return {
    installed: true,
    executablePath: exePath,
    version,
    checkedAt,
    channels:
      parsed.channels.length > 0
        ? parsed.channels
        : [
            {
              channel: 'agent-reach',
              status: docRes.ok ? 'ready' : 'needs_config',
              detail: combinedRaw.slice(0, 200) || 'Executed agent-reach doctor.',
            },
          ],
    rawOutput: combinedRaw,
    guidance: igGuidance,
  };
}

export interface FetchedSwipePayload {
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

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractSwipeFromAgentReachReadJson(
  envelope: Record<string, unknown>,
  parsedUrl: URL,
  platform: SwipePlatform
): FetchedSwipePayload | null {
  // Agent-Reach v1.6+ returns { schema_version, ok, result, error }
  if (envelope.ok === false || envelope.error) {
    return null;
  }

  const res = envelope.result !== undefined ? envelope.result : envelope;
  if (typeof res === 'string') {
    const text = res.trim();
    if (text.length < 15) return null;
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || parsedUrl.hostname;
    return {
      sourceUrl: parsedUrl.toString(),
      platform,
      authorHandle: parsedUrl.pathname.split('/').filter(Boolean)[0] || parsedUrl.hostname,
      title: firstLine.replace(/^#+\s*/, '').slice(0, 140),
      captionOrTranscript: text.slice(0, 3000),
      hookExtracted: deriveHook(text, firstLine),
      formatTag: `${platform.toUpperCase()} Capture`,
      thumbnailUrl: null,
      metricsSnapshot: {},
    };
  }

  if (!res || typeof res !== 'object') return null;
  const obj = res as Record<string, unknown>;
  const content = String(
    obj.content ||
      obj.text ||
      obj.markdown ||
      obj.transcript ||
      obj.description ||
      obj.caption ||
      obj.body ||
      ''
  ).trim();
  const title = String(obj.title || obj.headline || '').trim();
  if (!title && content.length < 15) return null;

  const authorRaw = String(
    obj.author || obj.author_handle || obj.uploader || obj.username || obj.channel || ''
  ).trim();
  const firstLine =
    title || content.split(/\r?\n/).find((l) => l.trim().length > 0) || parsedUrl.hostname;

  const metrics: SwipeMetricsSnapshot = {};
  if (typeof obj.views === 'number') metrics.views = obj.views;
  else if (typeof obj.view_count === 'number') metrics.views = obj.view_count;
  if (typeof obj.likes === 'number') metrics.likes = obj.likes;
  else if (typeof obj.like_count === 'number') metrics.likes = obj.like_count;
  if (typeof obj.comments === 'number') metrics.comments = obj.comments;
  else if (typeof obj.comment_count === 'number') metrics.comments = obj.comment_count;
  if (typeof obj.shares === 'number') metrics.shares = obj.shares;

  return {
    sourceUrl: parsedUrl.toString(),
    platform,
    authorHandle: authorRaw || parsedUrl.pathname.split('/').filter(Boolean)[0] || parsedUrl.hostname,
    title: firstLine.replace(/^#+\s*/, '').slice(0, 140),
    captionOrTranscript: (content || title).slice(0, 3000),
    hookExtracted: deriveHook(content || title, firstLine),
    formatTag: `${platform.toUpperCase()} Capture`,
    thumbnailUrl: typeof obj.thumbnail === 'string' ? obj.thumbnail : null,
    metricsSnapshot: metrics,
  };
}

async function tryYtDlpMetadata(url: string): Promise<FetchedSwipePayload | null> {
  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  const hasYtDlp = await execSafe(finder, ['yt-dlp'], 3000);
  if (!hasYtDlp.ok) return null;

  const res = await execSafe(
    'yt-dlp',
    ['--dump-single-json', '--no-download', '--no-warnings', url],
    15000
  );
  if (!res.ok || !res.stdout.trim()) return null;

  try {
    const data = JSON.parse(res.stdout) as Record<string, unknown>;
    const parsedUrl = new URL(url);
    const title = String(data.title || data.fulltitle || 'Extracted Video');
    const description = String(data.description || title);
    const uploader = String(data.uploader_id || data.uploader || data.channel || '');
    return {
      sourceUrl: url,
      platform: detectPlatform(parsedUrl),
      authorHandle: uploader ? (uploader.startsWith('@') ? uploader : `@${uploader}`) : '',
      title,
      captionOrTranscript: description.slice(0, 2500),
      hookExtracted: deriveHook(description, title),
      formatTag: detectPlatform(parsedUrl) === 'youtube' ? 'YouTube Reference' : 'Short-Form Video',
      thumbnailUrl: typeof data.thumbnail === 'string' ? data.thumbnail : null,
      metricsSnapshot: {
        views: typeof data.view_count === 'number' ? data.view_count : undefined,
        likes: typeof data.like_count === 'number' ? data.like_count : undefined,
        comments: typeof data.comment_count === 'number' ? data.comment_count : undefined,
      },
    };
  } catch {
    return null;
  }
}

async function tryOembedOrOpenGraph(parsedUrl: URL): Promise<{
  fetchedVia: 'oembed' | 'manual';
  payload: FetchedSwipePayload;
  warning?: string;
}> {
  const urlStr = parsedUrl.toString();
  const platform = detectPlatform(parsedUrl);

  // 1. YouTube oEmbed
  if (platform === 'youtube') {
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(urlStr)}&format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        const title = String(json.title || 'YouTube Reference');
        return {
          fetchedVia: 'oembed',
          payload: {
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
      // continue to OG fallback
    }
  }

  // 2. Reddit public JSON
  if (platform === 'reddit') {
    try {
      const cleanPath = parsedUrl.pathname.replace(/\/$/, '');
      const jsonUrl = `${parsedUrl.origin}${cleanPath}.json`;
      const res = await fetch(jsonUrl, {
        headers: { 'User-Agent': 'OrbitIG-LocalHub/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = (await res.json()) as Array<{
          data?: { children?: Array<{ data?: Record<string, unknown> }> };
        }>;
        const post = json?.[0]?.data?.children?.[0]?.data;
        if (post) {
          const title = String(post.title || 'Reddit Discussion');
          const selftext = String(post.selftext || '');
          const author = post.author ? `u/${String(post.author)}` : '';
          return {
            fetchedVia: 'oembed',
            payload: {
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
      // continue to OG fallback
    }
  }

  // 3. Generic HTML OpenGraph extraction
  try {
    const res = await fetch(urlStr, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const html = (await res.text()).slice(0, 180000);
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
          fetchedVia: 'oembed',
          payload: {
            sourceUrl: urlStr,
            platform,
            authorHandle: parsedUrl.pathname.split('/').filter(Boolean)[0] || parsedUrl.hostname,
            title,
            captionOrTranscript: ogDesc || title,
            hookExtracted: deriveHook(ogDesc || title, title),
            formatTag: platform === 'instagram' ? 'Instagram Reel' : 'Web Reference',
            thumbnailUrl: ogImage,
            metricsSnapshot: {},
          },
          warning:
            platform === 'instagram'
              ? 'Extracted public OpenGraph metadata. Run `agent-reach login instagram` (burner account) or paste caption/hook manually for full transcripts.'
              : undefined,
        };
      }
    }
  } catch {
    // Graceful fallback below
  }

  const slug = parsedUrl.pathname.split('/').filter(Boolean).slice(-1)[0] || parsedUrl.hostname;
  return {
    fetchedVia: 'manual',
    payload: {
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
      'Live fetch was blocked or offline; saved bookmark shell so you can paste caption/hook notes manually.',
  };
}

export async function fetchUrlViaAgentReach(
  rawUrl: string,
  customPath?: string | null
): Promise<{
  ok: boolean;
  fetchedVia: 'agent_reach' | 'oembed' | 'manual';
  item: FetchedSwipePayload;
  warning?: string;
}> {
  const parsedUrl = parseSafeHttpUrl(rawUrl);
  if (!parsedUrl) {
    throw new Error('Invalid URL: only http:// and https:// URLs are supported.');
  }

  const urlStr = parsedUrl.toString();
  const platform = detectPlatform(parsedUrl);
  const exePath = await resolveAgentReachExecutable(customPath);

  if (exePath && platform !== 'instagram') {
    // Agent-Reach v1.6+ outputs JSON for `agent-reach read <url>`
    const arRes = await execSafe(exePath, ['read', urlStr], 15000);
    if (arRes.ok && arRes.stdout.trim()) {
      const jsonEnv = tryParseJsonObject(arRes.stdout);
      if (jsonEnv) {
        const extracted = extractSwipeFromAgentReachReadJson(jsonEnv, parsedUrl, platform);
        if (extracted) {
          return {
            ok: true,
            fetchedVia: 'agent_reach',
            item: extracted,
          };
        }
      } else if (arRes.stdout.trim().length > 20) {
        const text = arRes.stdout.trim();
        const firstLine =
          text.split(/\r?\n/).find((l) => l.trim().length > 0) || parsedUrl.hostname;
        return {
          ok: true,
          fetchedVia: 'agent_reach',
          item: {
            sourceUrl: urlStr,
            platform,
            authorHandle: parsedUrl.pathname.split('/').filter(Boolean)[0] || parsedUrl.hostname,
            title: firstLine.replace(/^#+\s*/, '').slice(0, 140),
            captionOrTranscript: text.slice(0, 3000),
            hookExtracted: deriveHook(text, firstLine),
            formatTag: `${platform.toUpperCase()} Capture`,
            thumbnailUrl: null,
            metricsSnapshot: {},
          },
        };
      }
    }
  }

  // Try companion yt-dlp if installed locally (for YouTube/IG/TikTok video metadata)
  if (platform === 'youtube' || platform === 'instagram' || platform === 'tiktok') {
    const ytItem = await tryYtDlpMetadata(urlStr);
    if (ytItem) {
      return {
        ok: true,
        fetchedVia: exePath ? 'agent_reach' : 'oembed',
        item: ytItem,
      };
    }
  }

  const fallback = await tryOembedOrOpenGraph(parsedUrl);
  return {
    ok: true,
    fetchedVia: fallback.fetchedVia,
    item: fallback.payload,
    warning: fallback.warning,
  };
}

export interface AgentReachInstagramProfileResult {
  ok: boolean;
  reason?: 'needsCookies' | 'unavailable' | 'invalidHandle';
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
  reels: Array<{
    permalink: string | null;
    caption: string;
    hookText: string;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    postedAt: string;
  }>;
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

export async function fetchInstagramProfileViaAgentReach(
  rawHandle: string,
  customPath?: string | null
): Promise<AgentReachInstagramProfileResult> {
  const handle = normalizeHandle(rawHandle);
  if (!HANDLE_REGEX.test(handle)) {
    return {
      ok: false,
      reason: 'invalidHandle',
      guidance: 'Instagram handle must contain 1–30 letters, numbers, dots, or underscores.',
      reels: [],
    };
  }

  const profileUrl = `https://www.instagram.com/${handle}/`;
  const exePath = await resolveAgentReachExecutable(customPath);

  if (exePath) {
    // Agent-Reach v1.6+ Instagram CLI: `agent-reach instagram profile <handle>`
    const arRes = await execSafe(exePath, ['instagram', 'profile', handle, '--timeout', '15'], 18000);
    const jsonEnv = tryParseJsonObject(arRes.stdout);

    if (arRes.ok && jsonEnv && jsonEnv.ok === true && jsonEnv.result && typeof jsonEnv.result === 'object') {
      const p = jsonEnv.result as Record<string, unknown>;
      const reels: AgentReachInstagramProfileResult['reels'] = [];

      // Best-effort fetch recent posts via `agent-reach instagram posts <handle> --limit 6`
      const postsRes = await execSafe(
        exePath,
        ['instagram', 'posts', handle, '--limit', '6', '--timeout', '15'],
        18000
      );
      const postsEnv = tryParseJsonObject(postsRes.stdout);
      if (postsRes.ok && postsEnv && postsEnv.ok === true) {
        const rawPosts = Array.isArray(postsEnv.result)
          ? postsEnv.result
          : postsEnv.result &&
              typeof postsEnv.result === 'object' &&
              Array.isArray((postsEnv.result as { posts?: unknown[] }).posts)
            ? (postsEnv.result as { posts: unknown[] }).posts
            : [];
        for (const item of rawPosts) {
          if (!item || typeof item !== 'object') continue;
          const r = item as Record<string, unknown>;
          const caption = String(r.caption || r.text || '');
          reels.push({
            permalink: typeof r.url === 'string' ? r.url : typeof r.permalink === 'string' ? r.permalink : null,
            caption,
            hookText: deriveHook(caption, caption || 'Instagram Post'),
            views: toNumber(r.views ?? r.play_count ?? r.video_view_count),
            likes: toNumber(r.likes ?? r.like_count),
            comments: toNumber(r.comments ?? r.comment_count),
            shares: toNumber(r.shares ?? r.share_count),
            postedAt:
              typeof r.timestamp === 'string'
                ? r.timestamp
                : typeof r.posted_at === 'string'
                  ? r.posted_at
                  : nowIso(),
          });
        }
      }

      return {
        ok: true,
        guidance: 'Fetched public Instagram profile via Agent-Reach.',
        profile: {
          handle: normalizeHandle(String(p.username || p.handle || handle)) || handle,
          displayName: String(p.full_name || p.name || p.display_name || handle),
          bio: String(p.biography || p.bio || ''),
          followersCount: toNumber(p.followers_count ?? p.followers),
          followingCount: toNumber(p.following_count ?? p.following ?? p.follows_count),
          mediaCount: toNumber(p.media_count ?? p.posts_count ?? p.posts),
          avatarUrl:
            typeof p.profile_pic_url === 'string'
              ? p.profile_pic_url
              : typeof p.avatar_url === 'string'
                ? p.avatar_url
                : null,
        },
        reels,
      };
    }

    const errMsg =
      (jsonEnv && typeof jsonEnv.error === 'string' && jsonEnv.error) ||
      (jsonEnv &&
        jsonEnv.error &&
        typeof jsonEnv.error === 'object' &&
        typeof (jsonEnv.error as { message?: unknown }).message === 'string' &&
        String((jsonEnv.error as { message?: unknown }).message)) ||
      '';

    return {
      ok: false,
      reason: 'needsCookies',
      guidance:
        errMsg
          ? `Agent-Reach Instagram channel returned: ${errMsg}. Run \`agent-reach add instagram\` and \`agent-reach login instagram\` (optional burner account), or use Meta API / Quick Paste Bio & Captions.`
          : 'Instagram profile extraction requires `agent-reach add instagram` + `agent-reach login instagram` (optional burner account), or use Meta API / Quick Paste Bio & Captions.',
      reels: [],
    };
  }

  // Lightweight public OG probe (best-effort; Instagram often returns login wall)
  try {
    const res = await fetch(profileUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const html = (await res.text()).slice(0, 120000);
      const ogDesc = extractMetaContent(html, 'og:description') || '';
      const ogTitle = extractMetaContent(html, 'og:title') || '';
      const ogImage = extractMetaContent(html, 'og:image');

      const followersMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Followers/i);
      const followingMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Following/i);
      const postsMatch = ogDesc.match(/([\d.,]+[KMB]?)\s+Posts/i);

      if (ogTitle && !/login/i.test(ogTitle) && (followersMatch || ogDesc.length > 20)) {
        return {
          ok: true,
          guidance: 'Fetched public Instagram profile metadata.',
          profile: {
            handle,
            displayName: ogTitle.split('(')[0]?.trim() || handle,
            bio: ogDesc,
            followersCount: toNumber(followersMatch?.[1]),
            followingCount: toNumber(followingMatch?.[1]),
            mediaCount: toNumber(postsMatch?.[1]),
            avatarUrl: ogImage,
          },
          reels: [],
        };
      }
    }
  } catch {
    // Fall through cleanly
  }

  return {
    ok: false,
    reason: 'unavailable',
    guidance:
      'Agent-Reach is not installed locally and Instagram blocked anonymous preview. Using your provided bio/captions with the Heuristic Brand DNA Engine (or connect Meta API in Settings).',
    reels: [],
  };
}
