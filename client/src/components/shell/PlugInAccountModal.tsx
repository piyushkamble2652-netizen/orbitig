import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Instagram,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AppSettingsPublic, IngestAccountResult } from '@shared/types';
import { api } from '@client/lib/api';
import { Badge, Button, NativeDialog } from '@client/components/ui/Primitives';

export interface PlugInAccountModalProps {
  open: boolean;
  settings: AppSettingsPublic | null;
  onClose: () => void;
  onSuccess: (result: IngestAccountResult) => void;
  onSettingsUpdated?: (next: AppSettingsPublic) => void;
}

const PROGRESS_STEPS = [
  'Connecting to Meta Graph API',
  'Importing profile, Reels & private Insights',
  'Analyzing niche, hooks & content pillars',
  'Updating your 3D Solar System Star',
];

export function PlugInAccountModal({
  open,
  settings,
  onClose,
  onSuccess,
  onSettingsUpdated,
}: PlugInAccountModalProps) {
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaIgUserId, setMetaIgUserId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setSubmitting(false);
      setStepIdx(0);
      setMetaIgUserId(settings?.metaIgUserId ?? '');
    }
  }, [open, settings]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const tokenToUse = metaAccessToken.trim();
    if (!tokenToUse && !settings?.hasMetaAccessToken) {
      setError('Paste your Meta Access Token (EAA... or IGAA...) to connect your Instagram account.');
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
      setError(err instanceof Error ? err.message : 'Could not connect via Meta Graph API.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Connect Instagram Account"
      subtitle="Paste your Meta Access Token to pull your live profile, Reels, private Insights, and auto-fill Brand DNA."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="plug-in-account-form"
            loading={submitting}
            leftIcon={<Sparkles size={14} aria-hidden="true" />}
          >
            {submitting
              ? 'Connecting...'
              : settings?.hasMetaAccessToken && !metaAccessToken.trim()
                ? 'Sync Connected Account'
                : 'Connect Instagram'}
          </Button>
        </>
      }
    >
      <form
        id="plug-in-account-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12.5,
            lineHeight: 1.45,
            color: 'var(--text-secondary)',
          }}
        >
          <ShieldCheck
            size={16}
            style={{ color: 'var(--accent-emerald)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <span>
            Get your 60-day token from{' '}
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
                fontWeight: 600,
              }}
            >
              Meta App Dashboard <ExternalLink size={11} aria-hidden="true" />
            </a>{' '}
            → <strong>Instagram → Generate token</strong>. Supports both{' '}
            <code className="font-mono">EAA...</code> and <code className="font-mono">IGAA...</code>{' '}
            tokens.
          </span>
        </div>

        <div className="ui-field">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <label htmlFor="plugin-meta-token" className="ui-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Instagram size={13} aria-hidden="true" />
              <span>Meta Access Token *</span>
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
                ? 'Leave blank to sync saved token, or paste a new EAA... / IGAA... token'
                : 'Paste EAA... or IGAA... token'
            }
            value={metaAccessToken}
            onChange={(e) => setMetaAccessToken(e.target.value)}
            autoFocus
          />
        </div>

        <div className="ui-field">
          <label htmlFor="plugin-meta-igid" className="ui-label">
            Instagram Account ID (optional — shown under your handle in Meta)
          </label>
          <input
            id="plugin-meta-igid"
            className="ui-input font-mono"
            placeholder="e.g. 17841447039297331"
            value={metaIgUserId}
            onChange={(e) => setMetaIgUserId(e.target.value)}
          />
        </div>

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
    </NativeDialog>
  );
}
