import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getRawSettings, nowIso, toPublicSettings } from '../db/mappers.js';
import { checkDoctor } from '../services/agentReachService.js';
import {
  buildInstagramOAuthUrl,
  exchangeInstagramOAuthCode,
  testMetaToken,
} from '../services/metaGraphService.js';
import { upsertAccountFromMeta } from './accounts.js';
import { handleRouteError, sendError } from './helpers.js';

const UpdateSettingsSchema = z.object({
  aiProvider: z.enum(['heuristic', 'gemini', 'openai', 'anthropic']).optional(),
  aiModel: z.string().optional(),
  geminiApiKey: z.string().nullable().optional(),
  openaiApiKey: z.string().nullable().optional(),
  anthropicApiKey: z.string().nullable().optional(),
  metaAccessToken: z.string().nullable().optional(),
  metaIgUserId: z.string().nullable().optional(),
  metaBusinessAccountId: z.string().nullable().optional(),
  metaAppId: z.string().nullable().optional(),
  metaAppSecret: z.string().nullable().optional(),
  metaRedirectUri: z.string().nullable().optional(),
  agentReachPath: z.string().nullable().optional(),
  theme: z.enum(['dark', 'light', 'system']).optional(),
});

const MetaTestSchema = z.object({
  accessToken: z.string().optional(),
});

const MetaOAuthStartSchema = z.object({
  metaAppId: z.string().optional(),
  metaAppSecret: z.string().optional(),
  metaRedirectUri: z.string().optional(),
});

const MetaOAuthExchangeSchema = z.object({
  code: z.string().trim().min(1, 'Authorization code or callback URL is required'),
  redirectUri: z.string().optional(),
});

function resolveSecretUpdate(incoming: string | null | undefined, current: string | null): string | null {
  if (incoming === undefined) return current;
  if (incoming === null) return null;
  const trimmed = incoming.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractOAuthCode(input: string): string {
  const trimmed = input.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const qCode = url.searchParams.get('code');
      if (qCode) return qCode.replace(/#_$/, '');
    } catch {
      // fall through
    }
  }
  const match = trimmed.match(/(?:^|[?&])code=([^&#]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1]).replace(/#_$/, '');
  }
  return trimmed.replace(/#_$/, '');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createSettingsRouter(db: DatabaseSync): Router {
  const router = Router();
  const pendingStates = new Map<string, { redirectUri: string; expiresAt: number }>();

  const pruneStates = () => {
    const now = Date.now();
    for (const [k, v] of pendingStates.entries()) {
      if (v.expiresAt < now) pendingStates.delete(k);
    }
  };

  router.get('/settings', (_req, res) => {
    try {
      const raw = getRawSettings(db);
      res.json(toPublicSettings(raw));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put('/settings', (req, res) => {
    try {
      const body = UpdateSettingsSchema.parse(req.body ?? {});
      const current = getRawSettings(db);
      const now = nowIso();

      const next = {
        aiProvider: body.aiProvider ?? current.aiProvider,
        aiModel: body.aiModel ?? current.aiModel,
        geminiApiKey: resolveSecretUpdate(body.geminiApiKey, current.geminiApiKey),
        openaiApiKey: resolveSecretUpdate(body.openaiApiKey, current.openaiApiKey),
        anthropicApiKey: resolveSecretUpdate(body.anthropicApiKey, current.anthropicApiKey),
        metaAccessToken: resolveSecretUpdate(body.metaAccessToken, current.metaAccessToken),
        metaIgUserId: resolveSecretUpdate(body.metaIgUserId, current.metaIgUserId),
        metaBusinessAccountId: resolveSecretUpdate(
          body.metaBusinessAccountId,
          current.metaBusinessAccountId
        ),
        metaAppId: resolveSecretUpdate(body.metaAppId, current.metaAppId),
        metaAppSecret: resolveSecretUpdate(body.metaAppSecret, current.metaAppSecret),
        metaRedirectUri: resolveSecretUpdate(body.metaRedirectUri, current.metaRedirectUri),
        agentReachPath: resolveSecretUpdate(body.agentReachPath, current.agentReachPath),
        theme: body.theme ?? current.theme,
      };

      db.prepare(
        `UPDATE app_settings SET
          ai_provider = ?, ai_model = ?, gemini_api_key = ?, openai_api_key = ?,
          anthropic_api_key = ?, meta_access_token = ?, meta_ig_user_id = ?,
          meta_business_account_id = ?, meta_app_id = ?, meta_app_secret = ?,
          meta_redirect_uri = ?, agent_reach_path = ?, theme = ?, updated_at = ?
        WHERE id = 1`
      ).run(
        next.aiProvider,
        next.aiModel,
        next.geminiApiKey,
        next.openaiApiKey,
        next.anthropicApiKey,
        next.metaAccessToken,
        next.metaIgUserId,
        next.metaBusinessAccountId,
        next.metaAppId,
        next.metaAppSecret,
        next.metaRedirectUri,
        next.agentReachPath,
        next.theme,
        now
      );

      res.json(toPublicSettings(getRawSettings(db)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/integrations/agent-reach/doctor', async (_req, res) => {
    try {
      const settings = getRawSettings(db);
      const status = await checkDoctor(settings.agentReachPath);
      res.json(status);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/integrations/meta/test', async (req, res) => {
    try {
      const body = MetaTestSchema.parse(req.body ?? {});
      const settings = getRawSettings(db);
      const tokenToTest = body.accessToken?.trim() || settings.metaAccessToken || '';
      const result = await testMetaToken(tokenToTest);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/integrations/meta/oauth/start', (req, res) => {
    try {
      pruneStates();
      const body = MetaOAuthStartSchema.parse(req.body ?? {});
      const current = getRawSettings(db);
      const appId = body.metaAppId?.trim() || current.metaAppId || '';
      const appSecret = body.metaAppSecret?.trim() || current.metaAppSecret || '';
      const redirectUri = body.metaRedirectUri?.trim() || current.metaRedirectUri || '';

      if (body.metaAppId?.trim() || body.metaAppSecret?.trim() || body.metaRedirectUri?.trim()) {
        db.prepare(
          `UPDATE app_settings SET
            meta_app_id = ?, meta_app_secret = ?, meta_redirect_uri = ?, updated_at = ?
          WHERE id = 1`
        ).run(appId || null, appSecret || null, redirectUri || null, nowIso());
      }

      if (!appId) {
        sendError(res, 400, 'Enter your Meta Instagram App ID first.');
        return;
      }
      if (!appSecret) {
        sendError(res, 400, 'Enter your Meta Instagram App Secret so OrbitIG can exchange the OAuth code.');
        return;
      }
      if (!redirectUri || !/^https:\/\//i.test(redirectUri)) {
        sendError(
          res,
          400,
          'Meta requires an https:// Redirect URI (for example your ngrok/Cloudflare Tunnel URL ending in /api/integrations/meta/oauth/callback). Or use the 60-day Meta Dashboard Token option with zero HTTPS setup.'
        );
        return;
      }

      const state = crypto.randomBytes(16).toString('hex');
      pendingStates.set(state, { redirectUri, expiresAt: Date.now() + 10 * 60 * 1000 });
      const authorizeUrl = buildInstagramOAuthUrl({ appId, redirectUri, state });
      res.json({ ok: true, authorizeUrl, redirectUri });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/integrations/meta/oauth/callback', async (req, res) => {
    pruneStates();
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const errorDesc =
      typeof req.query.error_description === 'string' ? req.query.error_description : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    const renderPage = (title: string, message: string, payload?: Record<string, unknown>) => {
      const jsonPayload = payload ? JSON.stringify(payload).replace(/</g, '\\u003c') : 'null';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05060e;color:#f8fafc;font-family:system-ui,sans-serif;padding:24px}.card{max-width:440px;padding:28px;border-radius:18px;background:rgba(16,18,32,.9);border:1px solid rgba(255,255,255,.14);text-align:center}a{color:#f59e0b}</style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 10px">${escapeHtml(title)}</h2>
    <p style="opacity:.8;line-height:1.5;font-size:14px">${escapeHtml(message)}</p>
    <p style="margin-top:16px;font-size:13px"><a href="http://localhost:5173/">Return to OrbitIG</a></p>
  </div>
  <script>
    const payload = ${jsonPayload};
    if (payload && window.opener) {
      try { window.opener.postMessage(payload, '*'); } catch {}
      setTimeout(() => window.close(), 700);
    }
  </script>
</body></html>`);
    };

    if (errorParam) {
      renderPage(
        'Instagram Login Canceled',
        errorDesc || errorParam,
        { type: 'orbitig:meta-oauth-error', error: errorDesc || errorParam }
      );
      return;
    }

    const stateEntry = state ? pendingStates.get(state) : undefined;
    if (!stateEntry) {
      renderPage(
        'OAuth Session Expired',
        'The login state expired or did not match. Close this window and click Continue with Instagram again.',
        { type: 'orbitig:meta-oauth-error', error: 'OAuth state expired or invalid.' }
      );
      return;
    }
    pendingStates.delete(state);

    const settings = getRawSettings(db);
    if (!settings.metaAppId || !settings.metaAppSecret) {
      renderPage(
        'Missing Meta App Credentials',
        'Save your Instagram App ID and App Secret in OrbitIG first.',
        { type: 'orbitig:meta-oauth-error', error: 'Missing Meta App ID or App Secret.' }
      );
      return;
    }

    const exchanged = await exchangeInstagramOAuthCode({
      appId: settings.metaAppId,
      appSecret: settings.metaAppSecret,
      redirectUri: stateEntry.redirectUri,
      code,
    });

    if (!exchanged.ok || !exchanged.accessToken) {
      const errMsg = exchanged.error || 'Failed to exchange Instagram authorization code.';
      renderPage('Meta Login Failed', errMsg, {
        type: 'orbitig:meta-oauth-error',
        error: errMsg,
      });
      return;
    }

    const upsert = await upsertAccountFromMeta(db, {
      accessToken: exchanged.accessToken,
      igUserId: exchanged.userId,
      extraWarnings: exchanged.warnings,
    });

    if (!upsert.ok) {
      renderPage('Could Not Load Instagram Profile', upsert.error, {
        type: 'orbitig:meta-oauth-error',
        error: upsert.error,
      });
      return;
    }

    renderPage(
      `Connected @${upsert.result.account.handle}`,
      `Synced ${upsert.result.reelsImported} reels and populated Brand DNA. Closing this window...`,
      {
        type: 'orbitig:meta-oauth-success',
        accountId: upsert.result.account.id,
        handle: upsert.result.account.handle,
        reelsImported: upsert.result.reelsImported,
      }
    );
  });

  router.post('/integrations/meta/oauth/exchange', async (req, res) => {
    try {
      const body = MetaOAuthExchangeSchema.parse(req.body ?? {});
      const settings = getRawSettings(db);
      if (!settings.metaAppId || !settings.metaAppSecret) {
        sendError(res, 400, 'Save your Meta Instagram App ID and App Secret first.');
        return;
      }
      const redirectUri = body.redirectUri?.trim() || settings.metaRedirectUri || '';
      if (!redirectUri) {
        sendError(res, 400, 'Missing OAuth Redirect URI.');
        return;
      }
      const cleanCode = extractOAuthCode(body.code);
      const exchanged = await exchangeInstagramOAuthCode({
        appId: settings.metaAppId,
        appSecret: settings.metaAppSecret,
        redirectUri,
        code: cleanCode,
      });
      if (!exchanged.ok || !exchanged.accessToken) {
        sendError(res, 400, exchanged.error || 'Instagram code exchange failed.');
        return;
      }
      const upsert = await upsertAccountFromMeta(db, {
        accessToken: exchanged.accessToken,
        igUserId: exchanged.userId,
        extraWarnings: exchanged.warnings,
      });
      if (!upsert.ok) {
        sendError(res, 400, upsert.error);
        return;
      }
      res.status(upsert.existed ? 200 : 201).json(upsert.result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
