import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Instagram,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettingsPublic,
  IngestAccountRequest,
  IngestAccountResult,
} from '@shared/types';
import { api } from '@client/lib/api';
import { Badge, Button, NativeDialog } from '@client/components/ui/Primitives';

export interface PlugInAccountModalProps {
  open: boolean;
  settings: AppSettingsPublic | null;
  onClose: () => void;
  onSuccess: (result: IngestAccountResult) => void;
  onSettingsUpdated?: (next: AppSettingsPublic) => void;
}

type OnboardingTab = 'meta_login' | 'manual';

const PROGRESS_STEPS = [
  'Authenticating with Meta Instagram Graph API',
  'Pulling profile, Reels & private Insights (reach, saves, watch time)',
  'Analyzing niche, hooks & content pillars',
  'Populating Brand DNA & Solar System Star',
];

export function PlugInAccountModal({
  open,
  settings,
  onClose,
  onSuccess,
  onSettingsUpdated,
}: PlugInAccountModalProps) {
  const [tab, setTab] = useState<OnboardingTab>('meta_login');

  // Direct Meta Token (60-day Dashboard token — fastest zero-HTTPS flow)
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaIgUserId, setMetaIgUserId] = useState('');

  // Full Meta OAuth 2.0 Popup Login
  const [showOAuthConfig, setShowOAuthConfig] = useState(false);
  const [metaAppId, setMetaAppId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaRedirectUri, setMetaRedirectUri] = useState('');
  const [oauthCodePaste, setOauthCodePaste] = useState('');
  const [launchingOAuth, setLaunchingOAuth] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const isHttpsOrigin =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const liveHttpsRedirectUri = isHttpsOrigin
    ? `${window.location.origin}/api/integrations/meta/oauth/callback`
    : '';

  // Manual / Offline Sandbox fields
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [followersCount, setFollowersCount] = useState('');
  const [captionsText, setCaptionsText] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setSubmitting(false);
      setLaunchingOAuth(false);
      setStepIdx(0);
      setCopiedRedirect(false);
      setMetaAppId(settings?.metaAppId ?? '');
      const savedRedirect = settings?.metaRedirectUri?.trim() ?? '';
      const resolvedRedirect = isHttpsOrigin
        ? !savedRedirect || savedRedirect.includes('localhost')
          ? liveHttpsRedirectUri
          : savedRedirect
        : savedRedirect;
      setMetaRedirectUri(resolvedRedirect);
      setMetaIgUserId(settings?.metaIgUserId ?? '');
      if (isHttpsOrigin && !settings?.metaAppId) {
        setShowOAuthConfig(true);
      }
    }
  }, [open, settings, isHttpsOrigin, liveHttpsRedirectUri]);

  const handleCopyRedirectUri = async () => {
    const uriToCopy = metaRedirectUri.trim() || liveHttpsRedirectUri;
    if (!uriToCopy) return;
    try {
      await navigator.clipboard.writeText(uriToCopy);
      setCopiedRedirect(true);
      window.setTimeout(() => setCopiedRedirect(false), 1800);
    } catch {
      setError('Could not copy Redirect URI automatically — please select and copy it.');
    }
  };

  useEffect(() => {
    if (!submitting) return;
    setStepIdx(0);
    const timers = [
      window.setTimeout(() => setStepIdx(1), 350),
      window.setTimeout(() => setStepIdx(2), 900),
      window.setTimeout(() => setStepIdx(3), 1500),
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [submitting]);

  const handleContinueWithInstagramOAuth = async () => {
    setError(null);
    const effectiveAppId = metaAppId.trim() || settings?.metaAppId || '';
    const hasSecret = Boolean(metaAppSecret.trim() || settings?.hasMetaAppSecret);
    const effectiveRedirect = metaRedirectUri.trim() || settings?.metaRedirectUri || '';

    if (!effectiveAppId || !hasSecret || !effectiveRedirect) {
      setShowOAuthConfig(true);
      setError(
        'Enter your Meta Instagram App ID, App Secret, and HTTPS Redirect URI below to open the Instagram OAuth login popup — or paste a 60-day Meta Dashboard Token above for instant setup.'
      );
      return;
    }

    setLaunchingOAuth(true);
    try {
      const res = await api.startMetaOAuth({
        metaAppId: metaAppId.trim() || undefined,
        metaAppSecret: metaAppSecret.trim() || undefined,
        metaRedirectUri: metaRedirectUri.trim() || undefined,
      });
      if (!res.ok || !res.authorizeUrl) {
        setError(res.error || 'Could not initialize Meta Instagram OAuth.');
        return;
      }

      if (onSettingsUpdated) {
        api.getSettings().then(onSettingsUpdated).catch(() => {});
      }

      const popup = window.open(
        res.authorizeUrl,
        'orbitig-meta-oauth',
        'width=540,height=720,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer');
      }
      setMetaAppSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Meta OAuth login.');
    } finally {
      setLaunchingOAuth(false);
    }
  };

  const handleExchangeOAuthCode = async () => {
    if (!oauthCodePaste.trim()) {
      setError('Paste the callback URL or authorization code from Instagram OAuth.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.exchangeMetaOAuthCode({
        code: oauthCodePaste.trim(),
        redirectUri: metaRedirectUri.trim() || undefined,
      });
      setStepIdx(PROGRESS_STEPS.length);
      if (onSettingsUpdated) {
        api.getSettings().then(onSettingsUpdated).catch(() => {});
      }
      onSuccess(result);
      setOauthCodePaste('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to exchange Instagram OAuth code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadJsonPaste = () => {
    const raw = captionsText.trim();
    if (!raw.startsWith('{')) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.handle === 'string') setHandle(parsed.handle);
      if (typeof parsed.displayName === 'string') setDisplayName(parsed.displayName);
      if (typeof parsed.bio === 'string') setBio(parsed.bio);
      if (typeof parsed.followersCount === 'number') setFollowersCount(String(parsed.followersCount));
      if (Array.isArray(parsed.sampleCaptions)) {
        setCaptionsText(parsed.sampleCaptions.map(String).join('\n'));
      }
      setError(null);
    } catch {
      setError('Could not parse JSON paste. Check syntax or paste plain captions line by line.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'meta_login') {
      const tokenToUse = metaAccessToken.trim();
      if (!tokenToUse && !settings?.hasMetaAccessToken) {
        setError(
          'Paste your 60-day Meta Instagram Access Token (or use Continue with Instagram OAuth below).'
        );
        return;
      }

      setSubmitting(true);
      try {
        const result = await api.ingestAccount({
          mode: 'meta_api',
          metaAccessToken: tokenToUse || undefined,
          metaIgUserId: metaIgUserId.trim() || undefined,
        });
        setStepIdx(PROGRESS_STEPS.length);
        if (onSettingsUpdated) {
          api.getSettings().then(onSettingsUpdated).catch(() => {});
        }
        onSuccess(result);
        setMetaAccessToken('');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Meta Instagram connection failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Manual / Offline Sandbox
    let finalHandle = handle.trim().replace(/^@+/, '');
    let finalDisplayName = displayName.trim();
    let finalBio = bio.trim();
    let finalFollowers = followersCount ? Number(followersCount) : undefined;
    let sampleCaptions: string[] = [];

    if (captionsText.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(captionsText.trim()) as Record<string, unknown>;
        if (!finalHandle && typeof parsed.handle === 'string') {
          finalHandle = parsed.handle.replace(/^@+/, '');
        }
        if (!finalDisplayName && typeof parsed.displayName === 'string') {
          finalDisplayName = parsed.displayName;
        }
        if (!finalBio && typeof parsed.bio === 'string') {
          finalBio = parsed.bio;
        }
        if (finalFollowers === undefined && typeof parsed.followersCount === 'number') {
          finalFollowers = parsed.followersCount;
        }
        if (Array.isArray(parsed.sampleCaptions)) {
          sampleCaptions = parsed.sampleCaptions.map(String).filter(Boolean);
        }
      } catch {
        setError('Invalid JSON format. Fix JSON or enter plain captions one per line.');
        return;
      }
    } else if (captionsText.trim()) {
      sampleCaptions = captionsText
        .split(/\r?\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
    }

    if (!finalHandle) {
      setError('Please enter an Instagram @handle for Manual Sandbox mode.');
      return;
    }

    const payload: IngestAccountRequest = {
      handle: finalHandle,
      displayName: finalDisplayName || undefined,
      bio: finalBio || undefined,
      followersCount:
        finalFollowers !== undefined && Number.isFinite(finalFollowers) ? finalFollowers : undefined,
      sampleCaptions: sampleCaptions.length > 0 ? sampleCaptions : undefined,
      mode: 'manual',
    };

    setSubmitting(true);
    try {
      const result = await api.ingestAccount(payload);
      setStepIdx(PROGRESS_STEPS.length);
      onSuccess(result);
      setHandle('');
      setDisplayName('');
      setBio('');
      setFollowersCount('');
      setCaptionsText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sandbox account.');
    } finally {
      setSubmitting(false);
    }
  };

  const oauthConfigured = Boolean(
    (metaAppId.trim() || settings?.metaAppId) &&
      (metaAppSecret.trim() || settings?.hasMetaAppSecret) &&
      (metaRedirectUri.trim() || settings?.metaRedirectUri)
  );

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Connect Your Instagram Account"
      subtitle="Log in directly through Meta's official Instagram API to pull your live profile, Reels, and private Insights."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting || launchingOAuth}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="plug-in-account-form"
            loading={submitting}
            leftIcon={<Sparkles size={14} aria-hidden="true" />}
          >
            {tab === 'meta_login'
              ? submitting
                ? 'Connecting via Meta...'
                : settings?.hasMetaAccessToken && !metaAccessToken.trim()
                  ? 'Sync Saved Meta Account'
                  : 'Connect Directly via Meta'
              : submitting
                ? 'Analyzing Brand DNA...'
                : 'Create Sandbox Workspace'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Mode Tabs — Meta Login primary, Manual Sandbox secondary (Agent-Reach is reserved for Competitors & Swipe Vault) */}
        <div
          className="ui-tabs"
          role="tablist"
          aria-label="Account connection method"
          style={{ width: '100%', justifyContent: 'space-between' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'meta_login'}
            className={`ui-tab ${tab === 'meta_login' ? 'ui-tab--active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('meta_login')}
          >
            <Instagram size={14} aria-hidden="true" />
            <span>Login with Instagram (Meta)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'manual'}
            className={`ui-tab ${tab === 'manual' ? 'ui-tab--active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('manual')}
          >
            <ClipboardPaste size={14} aria-hidden="true" />
            <span>Manual / Offline Sandbox</span>
          </button>
        </div>

        <form
          id="plug-in-account-form"
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {tab === 'meta_login' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Clear architectural separation callout */}
              <div
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--tone-info-bg)',
                  border: '1px solid var(--tone-info-border)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <ShieldCheck
                  size={17}
                  style={{ color: 'var(--accent-emerald)', flexShrink: 0, marginTop: 1 }}
                  aria-hidden="true"
                />
                <div>
                  <strong>Direct Official Meta Connection (Zero Scraping):</strong> Your central Star
                  pulls profile data, Reels, and private Insights (<code className="font-mono">reach</code>,{' '}
                  <code className="font-mono">saved</code>, <code className="font-mono">shares</code>,{' '}
                  <code className="font-mono">ig_reels_avg_watch_time</code>) straight from Meta.{' '}
                  <strong>Agent-Reach</strong> stays dedicated to{' '}
                  <strong>Competitors (03 RIVALS)</strong> &amp; <strong>Swipe Vault (04 SWIPE)</strong>.
                </div>
              </div>

              {/* Option 1: Fastest — 60-Day Meta Dashboard Token (Zero HTTPS setup) */}
              <div
                style={{
                  padding: 15,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-default)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 11,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <KeyRound size={15} style={{ color: 'var(--accent-amber)' }} aria-hidden="true" />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      Option 1 — Instant Meta Login Token (Fastest · 60-Day Token)
                    </span>
                  </div>
                  <Badge tone="brand" size="sm">
                    {isHttpsOrigin ? 'Fastest 60-Day Setup' : 'Recommended for localhost'}
                  </Badge>
                </div>

                <ol
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    lineHeight: 1.45,
                  }}
                >
                  <li>
                    Open{' '}
                    <a
                      href="https://developers.facebook.com/apps/"
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        color: 'var(--accent-sky)',
                        textDecoration: 'underline',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      Meta for Developers <ExternalLink size={11} aria-hidden="true" />
                    </a>{' '}
                    (ensure your IG is a free <strong>Creator</strong> or <strong>Business</strong> account).
                  </li>
                  <li>
                    Go to <strong>Instagram → API setup with Instagram login → Generate token</strong>{' '}
                    (grants <code className="font-mono">instagram_business_basic</code> &amp;{' '}
                    <code className="font-mono">instagram_business_manage_insights</code>).
                  </li>
                  <li>
                    Paste the generated token below — your <code className="font-mono">@handle</code>,
                    Reels, private Insights &amp; Brand DNA fill automatically.
                  </li>
                </ol>

                <div className="ui-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label htmlFor="plugin-meta-token" className="ui-label">
                      Meta Instagram Access Token
                    </label>
                    {settings?.hasMetaAccessToken && (
                      <Badge tone="success" size="sm" dot>
                        Saved ({settings.metaAccessTokenMasked ?? '••••'})
                      </Badge>
                    )}
                  </div>
                  <input
                    id="plugin-meta-token"
                    type="password"
                    className="ui-input font-mono"
                    placeholder={
                      settings?.hasMetaAccessToken
                        ? 'Leave blank to use saved Meta token, or paste a new IGAA... token'
                        : 'IGAA...'
                    }
                    value={metaAccessToken}
                    onChange={(e) => setMetaAccessToken(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              {/* Option 2: Full OAuth 2.0 "Continue with Instagram" Popup */}
              <div
                style={{
                  padding: 15,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-default)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 11,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                        Option 2 — Continue with Instagram (OAuth Popup)
                      </span>
                      {isHttpsOrigin && (
                        <Badge tone="success" size="sm">
                          Auto-configured for live HTTPS
                        </Badge>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {isHttpsOrigin
                        ? 'Ready on live HTTPS — copy the auto-filled Redirect URI below to sign in via Instagram OAuth.'
                        : (
                          <>
                            Full Meta OAuth login popup that auto-exchanges into a 60-day token (requires an{' '}
                            <code className="font-mono">https://</code> Redirect URI such as ngrok/Cloudflare Tunnel).
                          </>
                        )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setShowOAuthConfig((v) => !v)}
                    >
                      {showOAuthConfig ? 'Hide App Config' : oauthConfigured ? 'Edit App Config' : 'Configure App'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={launchingOAuth}
                      leftIcon={<Instagram size={14} aria-hidden="true" />}
                      onClick={handleContinueWithInstagramOAuth}
                    >
                      Continue with Instagram
                    </Button>
                  </div>
                </div>

                {showOAuthConfig && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="ui-field">
                        <label htmlFor="oauth-app-id" className="ui-label">
                          Instagram App ID
                        </label>
                        <input
                          id="oauth-app-id"
                          className="ui-input font-mono"
                          placeholder="123456789012345"
                          value={metaAppId}
                          onChange={(e) => setMetaAppId(e.target.value)}
                        />
                      </div>
                      <div className="ui-field">
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <label htmlFor="oauth-app-secret" className="ui-label">
                            Instagram App Secret
                          </label>
                          {settings?.hasMetaAppSecret && (
                            <Badge tone="success" size="sm">
                              Saved
                            </Badge>
                          )}
                        </div>
                        <input
                          id="oauth-app-secret"
                          type="password"
                          className="ui-input font-mono"
                          placeholder={
                            settings?.hasMetaAppSecret ? 'Saved (leave blank to keep)' : 'App secret'
                          }
                          value={metaAppSecret}
                          onChange={(e) => setMetaAppSecret(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="ui-field">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <label htmlFor="oauth-redirect-uri" className="ui-label">
                          Valid OAuth Redirect URI (HTTPS — paste into Meta App Dashboard)
                        </label>
                        {isHttpsOrigin && (
                          <Badge tone="success" size="sm" dot>
                            Auto-filled for live HTTPS
                          </Badge>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          id="oauth-redirect-uri"
                          className="ui-input font-mono"
                          placeholder="https://your-domain.workers.dev/api/integrations/meta/oauth/callback"
                          value={metaRedirectUri}
                          onChange={(e) => setMetaRedirectUri(e.target.value)}
                        />
                        <Button
                          variant={copiedRedirect ? 'secondary' : 'outline'}
                          size="sm"
                          disabled={!metaRedirectUri.trim() && !liveHttpsRedirectUri}
                          leftIcon={
                            copiedRedirect ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <Copy size={13} aria-hidden="true" />
                            )
                          }
                          onClick={handleCopyRedirectUri}
                        >
                          {copiedRedirect ? 'Copied' : 'Copy Redirect URI'}
                        </Button>
                      </div>
                    </div>

                    {/* Optional callback URL / code paste if using a separate HTTPS redirect page */}
                    <div className="ui-field">
                      <label htmlFor="oauth-code-paste" className="ui-label">
                        Already redirected? Paste Callback URL or <code className="font-mono">code</code> (optional)
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          id="oauth-code-paste"
                          className="ui-input font-mono"
                          placeholder="https://.../?code=AQB...#_"
                          value={oauthCodePaste}
                          onChange={(e) => setOauthCodePaste(e.target.value)}
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!oauthCodePaste.trim() || submitting}
                          onClick={handleExchangeOAuthCode}
                        >
                          Exchange Code
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'manual' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="ui-field">
                  <label htmlFor="plugin-handle" className="ui-label">
                    Instagram Handle *
                  </label>
                  <input
                    id="plugin-handle"
                    className="ui-input"
                    placeholder="@yourhandle"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="ui-field">
                  <label htmlFor="plugin-name" className="ui-label">
                    Display Name (optional)
                  </label>
                  <input
                    id="plugin-name"
                    className="ui-input"
                    placeholder="Creator Studio"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              </div>

              <div className="ui-field">
                <label htmlFor="plugin-followers" className="ui-label">
                  Followers Count (optional)
                </label>
                <input
                  id="plugin-followers"
                  type="number"
                  min={0}
                  className="ui-input font-mono"
                  placeholder="12500"
                  value={followersCount}
                  onChange={(e) => setFollowersCount(e.target.value)}
                />
              </div>

              <div className="ui-field">
                <label htmlFor="plugin-bio" className="ui-label">
                  Instagram Bio
                </label>
                <textarea
                  id="plugin-bio"
                  className="ui-textarea"
                  rows={2}
                  placeholder="Paste your Instagram bio so OrbitIG can detect your niche, audience, and tone..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <div className="ui-field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="plugin-captions" className="ui-label">
                    Recent Reel Captions (one per line) or JSON Export
                  </label>
                  {captionsText.trim().startsWith('{') && (
                    <Button variant="ghost" size="xs" onClick={handleLoadJsonPaste}>
                      Parse JSON into fields
                    </Button>
                  )}
                </div>
                <textarea
                  id="plugin-captions"
                  className="ui-textarea"
                  rows={4}
                  placeholder={
                    'Stop editing Reels for 3 hours — try this 15-minute pacing system #reels #editing\n3 lighting mistakes making your studio look flat #filmmaking #creator'
                  }
                  value={captionsText}
                  onChange={(e) => setCaptionsText(e.target.value)}
                />
              </div>
            </div>
          )}

          {submitting && (
            <div className="ingest-steps" role="status" aria-live="polite">
              {PROGRESS_STEPS.map((label, idx) => {
                const done = idx < stepIdx;
                const active = idx === stepIdx;
                return (
                  <div
                    key={label}
                    className={`ingest-step ${
                      done ? 'ingest-step--done' : active ? 'ingest-step--active' : ''
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 size={15} aria-hidden="true" />
                    ) : active ? (
                      <Loader2 size={15} className="ui-spinner" style={{ border: 0 }} aria-hidden="true" />
                    ) : (
                      <span
                        style={{
                          width: 15,
                          height: 15,
                          borderRadius: '50%',
                          border: '1px solid var(--border-strong)',
                          display: 'inline-block',
                        }}
                        aria-hidden="true"
                      />
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--tone-danger-bg)',
                border: '1px solid var(--tone-danger-border)',
                color: 'var(--tone-danger-text)',
                fontSize: 12.5,
              }}
            >
              {error}
            </div>
          )}
        </form>
      </div>
    </NativeDialog>
  );
}
