import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  KeyRound,
  Radar,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AgentReachDoctorStatus,
  AiProvider,
  AppSettingsPublic,
  AppSettingsUpdate,
  MetaTokenTestResult,
} from '@shared/types';
import type { SettingsTab, ToastTone } from '@client/features/types';
import { api } from '@client/lib/api';
import { Badge, Button, NativeDialog } from '@client/components/ui/Primitives';

export interface SettingsModalProps {
  open: boolean;
  initialTab: SettingsTab;
  accountId: string | null;
  accountHandle?: string;
  settings: AppSettingsPublic | null;
  doctor: AgentReachDoctorStatus | null;
  onClose: () => void;
  onSettingsUpdated: (next: AppSettingsPublic) => void;
  onDoctorUpdated: (next: AgentReachDoctorStatus) => void;
  onShowToast: (title: string, tone?: ToastTone, description?: string) => void;
}

const DEFAULT_MODELS: Record<AiProvider, string> = {
  heuristic: 'local-heuristic-v1',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
};

export function SettingsModal({
  open,
  initialTab,
  accountId,
  accountHandle,
  settings,
  doctor,
  onClose,
  onSettingsUpdated,
  onDoctorUpdated,
  onShowToast,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // AI settings state
  const [aiProvider, setAiProvider] = useState<AiProvider>('heuristic');
  const [aiModel, setAiModel] = useState(DEFAULT_MODELS.heuristic);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [anthropicApiKey, setAnthropicApiKey] = useState('');

  // Meta Instagram Login & Graph API state
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaIgUserId, setMetaIgUserId] = useState('');
  const [metaBusinessAccountId, setMetaBusinessAccountId] = useState('');
  const [metaAppId, setMetaAppId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaRedirectUri, setMetaRedirectUri] = useState('');
  const [launchingOAuth, setLaunchingOAuth] = useState(false);
  const [testingMeta, setTestingMeta] = useState(false);
  const [metaTestResult, setMetaTestResult] = useState<MetaTokenTestResult | null>(null);

  // Agent-Reach Doctor state
  const [checkingDoctor, setCheckingDoctor] = useState(false);

  // Saving / Export state
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setMetaTestResult(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!settings) return;
    setAiProvider(settings.aiProvider);
    setAiModel(settings.aiModel || DEFAULT_MODELS[settings.aiProvider]);
    setMetaIgUserId(settings.metaIgUserId ?? '');
    setMetaBusinessAccountId(settings.metaBusinessAccountId ?? '');
    setMetaAppId(settings.metaAppId ?? '');
    setMetaRedirectUri(settings.metaRedirectUri ?? '');
  }, [settings]);

  const handleSaveAi = async () => {
    setSaving(true);
    try {
      const update: AppSettingsUpdate = {
        aiProvider,
        aiModel: aiModel.trim() || DEFAULT_MODELS[aiProvider],
      };
      if (geminiApiKey.trim()) update.geminiApiKey = geminiApiKey.trim();
      if (openaiApiKey.trim()) update.openaiApiKey = openaiApiKey.trim();
      if (anthropicApiKey.trim()) update.anthropicApiKey = anthropicApiKey.trim();

      const updated = await api.updateSettings(update);
      onSettingsUpdated(updated);
      setGeminiApiKey('');
      setOpenaiApiKey('');
      setAnthropicApiKey('');
      onShowToast('AI settings saved', 'success', `Active engine: ${updated.aiProvider}`);
    } catch (err) {
      onShowToast(
        'Failed to save AI settings',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (
    field: 'geminiApiKey' | 'openaiApiKey' | 'anthropicApiKey' | 'metaAccessToken' | 'metaAppSecret'
  ) => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({ [field]: null });
      onSettingsUpdated(updated);
      onShowToast('Credential cleared', 'info');
    } catch (err) {
      onShowToast('Failed to clear credential', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeta = async () => {
    setSaving(true);
    try {
      const update: AppSettingsUpdate = {
        metaIgUserId: metaIgUserId.trim() || null,
        metaBusinessAccountId: metaBusinessAccountId.trim() || null,
        metaAppId: metaAppId.trim() || null,
        metaRedirectUri: metaRedirectUri.trim() || null,
      };
      if (metaAccessToken.trim()) {
        update.metaAccessToken = metaAccessToken.trim();
      }
      if (metaAppSecret.trim()) {
        update.metaAppSecret = metaAppSecret.trim();
      }
      const updated = await api.updateSettings(update);
      onSettingsUpdated(updated);
      setMetaAccessToken('');
      setMetaAppSecret('');
      onShowToast('Meta Instagram Login settings saved', 'success');
    } catch (err) {
      onShowToast(
        'Failed to save Meta settings',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLaunchMetaOAuth = async () => {
    setLaunchingOAuth(true);
    try {
      const res = await api.startMetaOAuth({
        metaAppId: metaAppId.trim() || undefined,
        metaAppSecret: metaAppSecret.trim() || undefined,
        metaRedirectUri: metaRedirectUri.trim() || undefined,
      });
      if (!res.ok || !res.authorizeUrl) {
        onShowToast('Meta OAuth setup incomplete', 'warning', res.error);
        return;
      }
      const refreshed = await api.getSettings().catch(() => null);
      if (refreshed) onSettingsUpdated(refreshed);
      setMetaAppSecret('');
      const popup = window.open(
        res.authorizeUrl,
        'orbitig-meta-oauth',
        'width=540,height=720,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      onShowToast(
        'Could not open Meta OAuth login',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLaunchingOAuth(false);
    }
  };

  const handleTestMeta = async () => {
    setTestingMeta(true);
    setMetaTestResult(null);
    try {
      const res = await api.testMetaToken(
        metaAccessToken.trim() ? { accessToken: metaAccessToken.trim() } : {}
      );
      setMetaTestResult(res);
      onShowToast(
        res.ok ? 'Meta API connection verified' : 'Meta API test returned an error',
        res.ok ? 'success' : 'warning',
        res.ok ? `@${res.account?.username ?? 'connected'}` : res.error
      );
    } catch (err) {
      onShowToast(
        'Meta API connection failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTestingMeta(false);
    }
  };

  const handleRefreshDoctor = async () => {
    setCheckingDoctor(true);
    try {
      const res = await api.getAgentReachDoctor();
      onDoctorUpdated(res);
      onShowToast(
        res.installed ? 'Agent-Reach diagnostic refreshed' : 'Agent-Reach CLI not detected',
        res.installed ? 'success' : 'warning'
      );
    } catch (err) {
      onShowToast(
        'Doctor check failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCheckingDoctor(false);
    }
  };

  const handleExportJson = async () => {
    if (!accountId) return;
    setExporting(true);
    try {
      const payload = await api.exportWorkspace(accountId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (accountHandle || accountId).replace(/[^a-zA-Z0-9._-]/g, '');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `orbitig-${slug}-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onShowToast('Workspace exported to JSON', 'success', a.download);
    } catch (err) {
      onShowToast('Export failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Studio Settings & Integrations"
      subtitle="Configure BYOK AI engines, official Meta Graph API credentials, Agent-Reach diagnostics, and local backups."
      size="lg"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Tab Bar */}
        <div
          className="ui-tabs"
          role="tablist"
          aria-label="Settings sections"
          style={{ width: '100%', flexWrap: 'wrap' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            className={`ui-tab ${tab === 'ai' ? 'ui-tab--active' : ''}`}
            onClick={() => setTab('ai')}
          >
            <Cpu size={14} aria-hidden="true" />
            <span>BYOK AI Engine</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'meta'}
            className={`ui-tab ${tab === 'meta' ? 'ui-tab--active' : ''}`}
            onClick={() => setTab('meta')}
          >
            <KeyRound size={14} aria-hidden="true" />
            <span>Instagram Login (Meta)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'agent-reach'}
            className={`ui-tab ${tab === 'agent-reach' ? 'ui-tab--active' : ''}`}
            onClick={() => setTab('agent-reach')}
          >
            <Radar size={14} aria-hidden="true" />
            <span>Agent-Reach Doctor</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={`ui-tab ${tab === 'export' ? 'ui-tab--active' : ''}`}
            onClick={() => setTab('export')}
          >
            <Download size={14} aria-hidden="true" />
            <span>JSON Export</span>
          </button>
        </div>

        {/* TAB 1: BYOK AI */}
        {tab === 'ai' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="ui-field">
                <label htmlFor="settings-ai-provider" className="ui-label">
                  Active AI Engine
                </label>
                <select
                  id="settings-ai-provider"
                  className="ui-select"
                  value={aiProvider}
                  onChange={(e) => {
                    const next = e.target.value as AiProvider;
                    setAiProvider(next);
                    setAiModel(DEFAULT_MODELS[next]);
                  }}
                >
                  <option value="heuristic">Heuristic-Only (Free · Offline · Zero API Key)</option>
                  <option value="gemini">Google Gemini (BYOK)</option>
                  <option value="openai">OpenAI (BYOK)</option>
                  <option value="anthropic">Anthropic Claude (BYOK)</option>
                </select>
              </div>

              <div className="ui-field">
                <label htmlFor="settings-ai-model" className="ui-label">
                  Model Identifier
                </label>
                <input
                  id="settings-ai-model"
                  className="ui-input font-mono"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={DEFAULT_MODELS[aiProvider]}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-default)',
                fontSize: 12.5,
                color: 'var(--text-secondary)',
              }}
            >
              <ShieldCheck size={16} style={{ color: 'var(--accent-emerald)', flexShrink: 0 }} />
              <span>
                Keys are stored locally in SQLite and always returned masked. If an LLM call fails,
                OrbitIG falls back seamlessly to the local Heuristic Engine.
              </span>
            </div>

            {/* Key Inputs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="ui-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="key-gemini" className="ui-label">
                    Gemini API Key
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={settings?.hasGeminiApiKey ? 'success' : 'neutral'}>
                      {settings?.hasGeminiApiKey
                        ? `Saved (${settings.geminiApiKeyMasked ?? '••••'})`
                        : 'Not configured'}
                    </Badge>
                    {settings?.hasGeminiApiKey && (
                      <Button variant="ghost" size="xs" onClick={() => handleClearKey('geminiApiKey')}>
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
                <input
                  id="key-gemini"
                  type="password"
                  className="ui-input font-mono"
                  placeholder="AIza... (leave blank to keep existing)"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                />
              </div>

              <div className="ui-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="key-openai" className="ui-label">
                    OpenAI API Key
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={settings?.hasOpenaiApiKey ? 'success' : 'neutral'}>
                      {settings?.hasOpenaiApiKey
                        ? `Saved (${settings.openaiApiKeyMasked ?? '••••'})`
                        : 'Not configured'}
                    </Badge>
                    {settings?.hasOpenaiApiKey && (
                      <Button variant="ghost" size="xs" onClick={() => handleClearKey('openaiApiKey')}>
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
                <input
                  id="key-openai"
                  type="password"
                  className="ui-input font-mono"
                  placeholder="sk-... (leave blank to keep existing)"
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                />
              </div>

              <div className="ui-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="key-anthropic" className="ui-label">
                    Anthropic API Key
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={settings?.hasAnthropicApiKey ? 'success' : 'neutral'}>
                      {settings?.hasAnthropicApiKey
                        ? `Saved (${settings.anthropicApiKeyMasked ?? '••••'})`
                        : 'Not configured'}
                    </Badge>
                    {settings?.hasAnthropicApiKey && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => handleClearKey('anthropicApiKey')}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
                <input
                  id="key-anthropic"
                  type="password"
                  className="ui-input font-mono"
                  placeholder="sk-ant-... (leave blank to keep existing)"
                  value={anthropicApiKey}
                  onChange={(e) => setAnthropicApiKey(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="primary" loading={saving} onClick={handleSaveAi}>
                Save AI Configuration
              </Button>
            </div>
          </div>
        )}

        {/* TAB 2: META INSTAGRAM LOGIN */}
        {tab === 'meta' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  Direct Meta Instagram Login (Your Central Account)
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Powers your central Star&apos;s live profile, Reels &amp; private Insights (reach,
                  saves, shares, avg watch time). Agent-Reach stays dedicated to Competitors &amp; Swipe Vault.
                </p>
              </div>
              <Badge tone={settings?.hasMetaAccessToken ? 'success' : 'neutral'} dot>
                {settings?.hasMetaAccessToken
                  ? `Connected (${settings.metaAccessTokenMasked ?? '••••'})`
                  : 'Not connected'}
              </Badge>
            </div>

            <div className="ui-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="meta-token-input" className="ui-label">
                  60-Day Meta Instagram Access Token (Fastest)
                </label>
                {settings?.hasMetaAccessToken && (
                  <Button variant="ghost" size="xs" onClick={() => handleClearKey('metaAccessToken')}>
                    Clear saved token
                  </Button>
                )}
              </div>
              <input
                id="meta-token-input"
                type="password"
                className="ui-input font-mono"
                placeholder="Paste IGAA... token from Meta App Dashboard -> Generate token"
                value={metaAccessToken}
                onChange={(e) => setMetaAccessToken(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="ui-field">
                <label htmlFor="meta-app-id" className="ui-label">
                  Meta Instagram App ID (for OAuth Login)
                </label>
                <input
                  id="meta-app-id"
                  className="ui-input font-mono"
                  placeholder="123456789012345"
                  value={metaAppId}
                  onChange={(e) => setMetaAppId(e.target.value)}
                />
              </div>
              <div className="ui-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="meta-app-secret" className="ui-label">
                    Meta Instagram App Secret
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {settings?.hasMetaAppSecret && (
                      <>
                        <Badge tone="success" size="sm">
                          Saved ({settings.metaAppSecretMasked ?? '••••'})
                        </Badge>
                        <Button variant="ghost" size="xs" onClick={() => handleClearKey('metaAppSecret')}>
                          Clear
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <input
                  id="meta-app-secret"
                  type="password"
                  className="ui-input font-mono"
                  placeholder="Leave blank to keep saved secret"
                  value={metaAppSecret}
                  onChange={(e) => setMetaAppSecret(e.target.value)}
                />
              </div>
            </div>

            <div className="ui-field">
              <label htmlFor="meta-redirect-uri" className="ui-label">
                OAuth Redirect URI (HTTPS — e.g. https://your-tunnel.ngrok-free.app/api/integrations/meta/oauth/callback)
              </label>
              <input
                id="meta-redirect-uri"
                className="ui-input font-mono"
                placeholder="https://.../api/integrations/meta/oauth/callback"
                value={metaRedirectUri}
                onChange={(e) => setMetaRedirectUri(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="ui-field">
                <label htmlFor="meta-ig-id" className="ui-label">
                  Own Instagram User ID (auto-detected)
                </label>
                <input
                  id="meta-ig-id"
                  className="ui-input font-mono"
                  placeholder="17841400..."
                  value={metaIgUserId}
                  onChange={(e) => setMetaIgUserId(e.target.value)}
                />
              </div>
              <div className="ui-field">
                <label htmlFor="meta-biz-id" className="ui-label">
                  IG Business Account ID (optional Competitor Discovery)
                </label>
                <input
                  id="meta-biz-id"
                  className="ui-input font-mono"
                  placeholder="17841400..."
                  value={metaBusinessAccountId}
                  onChange={(e) => setMetaBusinessAccountId(e.target.value)}
                />
              </div>
            </div>

            {metaTestResult && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-md)',
                  background: metaTestResult.ok ? 'var(--tone-success-bg)' : 'var(--tone-warning-bg)',
                  border: `1px solid ${
                    metaTestResult.ok ? 'var(--tone-success-border)' : 'var(--tone-warning-border)'
                  }`,
                  fontSize: 12.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  {metaTestResult.ok ? (
                    <CheckCircle2 size={15} />
                  ) : (
                    <XCircle size={15} />
                  )}
                  <span>
                    {metaTestResult.ok
                      ? `Verified @${metaTestResult.account?.username} (${metaTestResult.account?.followersCount?.toLocaleString() ?? 0} followers)`
                      : metaTestResult.error || 'Token check failed'}
                  </span>
                </div>
                {metaTestResult.guidance && (
                  <span style={{ color: 'var(--text-secondary)' }}>{metaTestResult.guidance}</span>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" loading={launchingOAuth} onClick={handleLaunchMetaOAuth}>
                Continue with Instagram (OAuth)
              </Button>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="outline" loading={testingMeta} onClick={handleTestMeta}>
                  Test Token
                </Button>
                <Button variant="primary" loading={saving} onClick={handleSaveMeta}>
                  Save Meta Credentials
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: AGENT-REACH DOCTOR */}
        {tab === 'agent-reach' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Agent-Reach CLI Diagnostics</div>
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Dedicated to Competitor Analysis (03 RIVALS) &amp; cross-platform Swipe Vault (04 SWIPE) — never used to log into your own central account.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={checkingDoctor}
                leftIcon={<RefreshCw size={13} aria-hidden="true" />}
                onClick={handleRefreshDoctor}
              >
                Refresh Doctor
              </Button>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Badge tone={doctor?.installed ? 'success' : 'warning'} dot>
                  {doctor?.installed ? 'CLI Installed' : 'CLI Not Detected'}
                </Badge>
                {doctor?.version && <Badge tone="neutral">{doctor.version}</Badge>}
              </div>
              {doctor?.executablePath && (
                <code className="font-mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {doctor.executablePath}
                </code>
              )}
            </div>

            {doctor && doctor.channels.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                  gap: 8,
                }}
              >
                {doctor.channels.map((ch) => (
                  <div
                    key={ch.channel}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{ch.channel}</span>
                      <Badge
                        tone={
                          ch.status === 'ready'
                            ? 'success'
                            : ch.status === 'needs_config'
                              ? 'warning'
                              : 'neutral'
                        }
                        size="sm"
                      >
                        {ch.status === 'ready'
                          ? 'Ready'
                          : ch.status === 'needs_config'
                            ? 'Needs Config'
                            : 'Unavailable'}
                      </Badge>
                    </div>
                    {ch.detail && (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{ch.detail}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                padding: 12,
                borderRadius: 'var(--radius-md)',
                background: 'var(--tone-warning-bg)',
                border: '1px solid var(--tone-warning-border)',
                fontSize: 12.5,
              }}
            >
              <strong>Optional Instagram Channel (Burner-Account Login Tip):</strong> Instagram
              heavily rate-limits anonymous scrapers. To unlock public competitor/Reel reads via
              Agent-Reach, run <code className="font-mono">agent-reach add instagram</code> and{' '}
              <code className="font-mono">agent-reach login instagram</code> using a dedicated{' '}
              <strong>burner Instagram account</strong> (never your primary creator account). For
              your own private Reel metrics, always prefer the official Meta Graph API tab.
            </div>

            {doctor?.rawOutput && (
              <details>
                <summary
                  style={{
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                  }}
                >
                  View raw agent-reach doctor output
                </summary>
                <pre
                  className="font-mono"
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-default)',
                    fontSize: 11.5,
                    overflowX: 'auto',
                    maxHeight: 200,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {doctor.rawOutput}
                </pre>
              </details>
            )}
          </div>
        )}

        {/* TAB 4: EXPORT */}
        {tab === 'export' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                padding: 16,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                Export Local Workspace Snapshot (JSON)
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Downloads a complete, portable backup for{' '}
                <strong>@{accountHandle?.replace(/^@/, '') || 'active account'}</strong> including
                Brand DNA, Reel Analytics, Competitors, Swipe Vault items, Reel Ideas, Scripts,
                Production Drafts, and Hooks Library.
              </p>
              <div style={{ marginTop: 6 }}>
                <Button
                  variant="primary"
                  loading={exporting}
                  disabled={!accountId}
                  leftIcon={<Download size={14} aria-hidden="true" />}
                  onClick={handleExportJson}
                >
                  Download Workspace JSON
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </NativeDialog>
  );
}
