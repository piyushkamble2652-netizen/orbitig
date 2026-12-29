import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Hash,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import type { BrandDNA, ContentPillar } from '@shared/types';
import { api } from '@client/lib/api';
import { formatShortDate } from '@client/lib/format';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  Button,
  EmptyState,
  LayerTabs,
  NativeDialog,
} from '@client/components/ui/Primitives';

type DnaTab = 'identity' | 'pillars' | 'hooks';

const PILLAR_PALETTE = [
  '#EC4899',
  '#F59E0B',
  '#8B5CF6',
  '#06B6D4',
  '#10B981',
  '#6366F1',
  '#F43F5E',
  '#38BDF8',
];

function normalizeConfidencePct(raw: number | undefined): number {
  const value = Number(raw) || 0;
  if (value <= 0) return 0;
  return Math.round(value <= 1 ? value * 100 : Math.min(100, value));
}

function createEmptyPillar(index: number): ContentPillar {
  return {
    id: `pillar-${Date.now()}-${index}`,
    name: '',
    description: '',
    targetPercent: 25,
    color: PILLAR_PALETTE[index % PILLAR_PALETTE.length],
    exampleTopics: [],
  };
}

export function BrandDnaView({
  accountId,
  hub,
  onRefreshHub,
  onShowToast,
}: BranchViewProps) {
  const [dna, setDna] = useState<BrandDNA>(hub.brandDna);
  const [activeTab, setActiveTab] = useState<DnaTab>('identity');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedHook, setCopiedHook] = useState<string | null>(null);

  // Layer 3: Personalize Identity Modal
  const [editIdentityOpen, setEditIdentityOpen] = useState(false);
  const [identityDraft, setIdentityDraft] = useState({
    niche: hub.brandDna.niche,
    subNiche: hub.brandDna.subNiche,
    targetAudience: hub.brandDna.targetAudience,
    toneOfVoice: hub.brandDna.toneOfVoice,
    valueProposition: hub.brandDna.valueProposition,
    visualStyleNotes: hub.brandDna.visualStyleNotes,
    postingCadenceTarget: hub.brandDna.postingCadenceTarget,
  });

  // Layer 3: Pillar Add/Edit Modal
  const [editingPillar, setEditingPillar] = useState<ContentPillar | null>(null);
  const [isNewPillar, setIsNewPillar] = useState(false);
  const [topicInput, setTopicInput] = useState('');

  // Layer 3: Add Hook / Hashtags Modals
  const [addHookOpen, setAddHookOpen] = useState(false);
  const [newHookPattern, setNewHookPattern] = useState('');
  const [addTagsOpen, setAddTagsOpen] = useState(false);
  const [newHashtagsInput, setNewHashtagsInput] = useState('');

  useEffect(() => {
    let cancelled = false;
    setDna(hub.brandDna);
    setLoading(true);
    api
      .getBrandDna(accountId)
      .then((fresh) => {
        if (!cancelled && fresh) {
          setDna(fresh);
        }
      })
      .catch(() => {
        // Keep hub.brandDna fallback
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, hub.brandDna]);

  const totalPillarWeight = useMemo(
    () => dna.contentPillars.reduce((sum, p) => sum + (Number(p.targetPercent) || 0), 0),
    [dna.contentPillars]
  );

  const isPersonalized = dna.analysisSource === 'manual';

  async function persistDna(next: BrandDNA, toastTitle: string, toastDesc?: string) {
    setSaving(true);
    try {
      const cleanedPillars = next.contentPillars
        .filter((p) => p.name.trim().length > 0)
        .map((p, idx) => ({
          ...p,
          name: p.name.trim(),
          description: p.description.trim(),
          targetPercent: Math.max(0, Math.min(100, Math.round(Number(p.targetPercent) || 0))),
          color: p.color || PILLAR_PALETTE[idx % PILLAR_PALETTE.length],
        }));

      const saved = await api.updateBrandDna(accountId, {
        niche: next.niche.trim(),
        subNiche: next.subNiche.trim(),
        targetAudience: next.targetAudience.trim(),
        toneOfVoice: next.toneOfVoice.trim(),
        valueProposition: next.valueProposition.trim(),
        visualStyleNotes: next.visualStyleNotes.trim(),
        postingCadenceTarget: Math.max(1, Math.min(21, Number(next.postingCadenceTarget) || 3)),
        contentPillars: cleanedPillars,
        topHashtags: next.topHashtags,
        hookPatterns: next.hookPatterns,
        analysisSource: 'manual',
      });
      setDna(saved);
      await onRefreshHub();
      onShowToast(toastTitle, 'success', toastDesc);
      return true;
    } catch (err) {
      onShowToast(
        'Failed to save Brand DNA',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  function openPersonalizeModal() {
    setIdentityDraft({
      niche: dna.niche,
      subNiche: dna.subNiche,
      targetAudience: dna.targetAudience,
      toneOfVoice: dna.toneOfVoice,
      valueProposition: dna.valueProposition,
      visualStyleNotes: dna.visualStyleNotes,
      postingCadenceTarget: dna.postingCadenceTarget,
    });
    setEditIdentityOpen(true);
  }

  async function handleSaveIdentity(e: React.FormEvent) {
    e.preventDefault();
    const ok = await persistDna(
      { ...dna, ...identityDraft },
      'Brand DNA personalized',
      'Synced across Idea Generator, Script Studio, and Calendar cadence.'
    );
    if (ok) setEditIdentityOpen(false);
  }

  async function handleReAnalyze() {
    setAnalyzing(true);
    try {
      const refreshed = await api.autoAnalyzeBrandDna(accountId);
      setDna(refreshed);
      await onRefreshHub();
      onShowToast(
        'Account re-analyzed',
        'success',
        `Updated from ${refreshed.analysisSource} engine (${normalizeConfidencePct(refreshed.aiConfidence)}% confidence).`
      );
    } catch (err) {
      onShowToast(
        'Re-analysis failed',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function openNewPillarModal() {
    setIsNewPillar(true);
    setEditingPillar(createEmptyPillar(dna.contentPillars.length));
    setTopicInput('');
  }

  function openEditPillarModal(pillar: ContentPillar) {
    setIsNewPillar(false);
    setEditingPillar({ ...pillar, exampleTopics: [...pillar.exampleTopics] });
    setTopicInput('');
  }

  function addTopicToEditingPillar() {
    const cleaned = topicInput.trim();
    if (!cleaned || !editingPillar) return;
    if (!editingPillar.exampleTopics.includes(cleaned)) {
      setEditingPillar({
        ...editingPillar,
        exampleTopics: [...editingPillar.exampleTopics, cleaned],
      });
    }
    setTopicInput('');
  }

  async function handleSavePillar(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPillar || !editingPillar.name.trim()) {
      onShowToast('Pillar name is required', 'warning');
      return;
    }
    const nextPillars = isNewPillar
      ? [...dna.contentPillars, editingPillar]
      : dna.contentPillars.map((p) => (p.id === editingPillar.id ? editingPillar : p));
    const ok = await persistDna(
      { ...dna, contentPillars: nextPillars },
      isNewPillar ? 'Content pillar added' : 'Content pillar updated'
    );
    if (ok) setEditingPillar(null);
  }

  async function handleDeletePillar(pillarId: string) {
    const nextPillars = dna.contentPillars.filter((p) => p.id !== pillarId);
    const ok = await persistDna({ ...dna, contentPillars: nextPillars }, 'Pillar removed');
    if (ok && editingPillar?.id === pillarId) setEditingPillar(null);
  }

  async function handleAutoBalancePillars() {
    const count = dna.contentPillars.length;
    if (count === 0) return;
    const base = Math.floor(100 / count);
    const remainder = 100 - base * count;
    const balanced = dna.contentPillars.map((p, idx) => ({
      ...p,
      targetPercent: base + (idx < remainder ? 1 : 0),
    }));
    await persistDna({ ...dna, contentPillars: balanced }, 'Pillars auto-balanced to 100%');
  }

  async function handleAddHookPattern(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newHookPattern.trim();
    if (!trimmed) return;
    const merged = dna.hookPatterns.includes(trimmed)
      ? dna.hookPatterns
      : [...dna.hookPatterns, trimmed];
    const ok = await persistDna({ ...dna, hookPatterns: merged }, 'Hook pattern saved');
    if (ok) {
      setNewHookPattern('');
      setAddHookOpen(false);
    }
  }

  async function handleRemoveHookPattern(pattern: string) {
    await persistDna(
      { ...dna, hookPatterns: dna.hookPatterns.filter((h) => h !== pattern) },
      'Hook pattern removed'
    );
  }

  async function handleCopyHookPattern(pattern: string) {
    try {
      await navigator.clipboard.writeText(pattern);
      setCopiedHook(pattern);
      window.setTimeout(() => setCopiedHook(null), 1500);
      onShowToast('Hook pattern copied', 'success');
    } catch {
      onShowToast('Copy failed', 'warning');
    }
  }

  async function handleAddHashtags(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newHashtagsInput
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`));
    if (cleaned.length === 0) return;
    const merged = Array.from(new Set([...dna.topHashtags, ...cleaned]));
    const ok = await persistDna({ ...dna, topHashtags: merged }, 'Hashtags updated');
    if (ok) {
      setNewHashtagsInput('');
      setAddTagsOpen(false);
    }
  }

  async function handleRemoveHashtag(tag: string) {
    await persistDna(
      { ...dna, topHashtags: dna.topHashtags.filter((t) => t !== tag) },
      `Removed ${tag}`
    );
  }

  async function handleCopyAllHashtags() {
    if (dna.topHashtags.length === 0) return;
    try {
      await navigator.clipboard.writeText(dna.topHashtags.join(' '));
      setCopiedTags(true);
      onShowToast('Hashtags copied', 'success', `${dna.topHashtags.length} tags copied.`);
      window.setTimeout(() => setCopiedTags(false), 1800);
    } catch {
      onShowToast('Copy failed', 'warning', 'Clipboard permission was denied.');
    }
  }

  const toneChips = useMemo(
    () =>
      dna.toneOfVoice
        .split(/[,·•/|;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= 28)
        .slice(0, 3),
    [dna.toneOfVoice]
  );

  const confidencePct = normalizeConfidencePct(dna.aiConfidence);

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — EDITORIAL IDENTITY POSTER HERO
         ============================================================ */}
      <section className="ux-hero" aria-label="Brand Identity Poster">
        <div className="ux-hero__top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="ux-kicker">
              {isPersonalized ? (
                <UserCheck size={12} aria-hidden="true" />
              ) : (
                <Sparkles size={12} aria-hidden="true" />
              )}
              <span>
                @{hub.account.handle.replace(/^@/, '')} ·{' '}
                {isPersonalized ? 'PERSONALIZED DNA' : `AUTO-DETECTED (${dna.analysisSource})`}
              </span>
            </span>
            <Badge tone="info" size="sm" className="font-mono tabular-nums">
              {confidencePct}% confidence
            </Badge>
            {loading && (
              <Badge tone="neutral" size="sm">
                Syncing…
              </Badge>
            )}
          </div>

          <div className="ux-hero__actions">
            <Button
              variant="secondary"
              size="sm"
              loading={analyzing}
              leftIcon={<RefreshCw size={14} aria-hidden="true" />}
              onClick={handleReAnalyze}
            >
              Re-Analyze
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Edit3 size={14} aria-hidden="true" />}
              onClick={openPersonalizeModal}
            >
              Personalize DNA
            </Button>
          </div>
        </div>

        {/* Niche Headline & Editorial Value Proposition */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 820 }}>
          <h2 className="ux-headline">
            {dna.niche || 'Define Your Signature Niche'}
          </h2>
          {dna.subNiche && (
            <div className="ux-meta-quiet" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              {dna.subNiche}
            </div>
          )}
          <p className="ux-quote" style={{ marginTop: 4 }}>
            “{dna.valueProposition || 'Add your core creator promise to guide every hook, script, and Reel concept.'}”
          </p>
        </div>

        {/* Short Editorial Tone & Cadence Pills (full Audience & Tone live in Identity tab) */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Badge tone="success" size="md" className="font-mono tabular-nums">
            {dna.postingCadenceTarget} Reels / week
          </Badge>
          {toneChips.map((chip) => (
            <Badge key={chip} tone="neutral" size="md">
              {chip}
            </Badge>
          ))}
        </div>

        {/* 4-Color Pillar Proportion Bar */}
        {dna.contentPillars.length > 0 && (
          <div style={{ paddingTop: 18, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="ux-pillar-bar" aria-label="Content pillar mix">
              {dna.contentPillars.map((pillar, idx) => (
                <div
                  key={pillar.id}
                  title={`${pillar.name}: ${pillar.targetPercent}%`}
                  style={{
                    width: `${
                      totalPillarWeight > 0
                        ? (pillar.targetPercent / Math.max(100, totalPillarWeight)) * 100
                        : 0
                    }%`,
                    background: pillar.color || PILLAR_PALETTE[idx % PILLAR_PALETTE.length],
                    borderRadius: 'var(--radius-full)',
                    transition: 'width 240ms ease',
                  }}
                />
              ))}
            </div>
            <div className="ux-pillar-legend">
              {dna.contentPillars.map((pillar, idx) => (
                <span key={pillar.id} className="ux-pillar-legend__item">
                  <span
                    className="ux-pillar-legend__dot"
                    style={{
                      background: pillar.color || PILLAR_PALETTE[idx % PILLAR_PALETTE.length],
                    }}
                  />
                  <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    {pillar.name}
                  </strong>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {pillar.targetPercent}%
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ============================================================
          LAYER 2 — FOCUSED SEGMENTED VIEW
         ============================================================ */}
      <div className="ux-layer-bar">
        <LayerTabs
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Brand DNA sections"
          options={[
            { id: 'identity', label: 'Identity' },
            { id: 'pillars', label: 'Content Pillars', count: dna.contentPillars.length },
            {
              id: 'hooks',
              label: 'Hooks & Hashtags',
              count: dna.hookPatterns.length + dna.topHashtags.length,
            },
          ]}
        />

        {activeTab === 'pillars' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Badge
              tone={totalPillarWeight === 100 ? 'success' : 'warning'}
              size="md"
              className="font-mono tabular-nums"
            >
              Mix: {totalPillarWeight}%
            </Badge>
            {totalPillarWeight !== 100 && dna.contentPillars.length > 0 && (
              <Button variant="outline" size="xs" onClick={handleAutoBalancePillars} loading={saving}>
                Auto-Balance 100%
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={14} aria-hidden="true" />}
              onClick={openNewPillarModal}
            >
              Add Pillar
            </Button>
          </div>
        )}

        {activeTab === 'hooks' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Hash size={14} aria-hidden="true" />}
              onClick={() => setAddTagsOpen(true)}
            >
              Add Hashtags
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Wand2 size={14} aria-hidden="true" />}
              onClick={() => setAddHookOpen(true)}
            >
              Add Hook Pattern
            </Button>
          </div>
        )}
      </div>

      {/* TAB 1: IDENTITY */}
      {activeTab === 'identity' && (
        <div className="ux-grid-2">
          <div className="ux-card">
            <span className="ux-kicker ux-kicker--muted">VOICE & POSITIONING</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div className="ux-focal-stat__label">Target Audience</div>
                <p style={{ marginTop: 6, fontSize: 15, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                  {dna.targetAudience || 'Not specified yet.'}
                </p>
              </div>
              <hr className="ux-divider" />
              <div>
                <div className="ux-focal-stat__label">Tone of Voice</div>
                <p style={{ marginTop: 6, fontSize: 15, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                  {dna.toneOfVoice || 'Not specified yet.'}
                </p>
              </div>
            </div>
            <div className="ux-card__footer">
              <span className="ux-meta-quiet">Updated {formatShortDate(dna.updatedAt)}</span>
              <Button variant="outline" size="xs" onClick={openPersonalizeModal}>
                Edit Positioning
              </Button>
            </div>
          </div>

          <div className="ux-card">
            <span className="ux-kicker ux-kicker--muted">VISUAL DIRECTION & CADENCE</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div className="ux-focal-stat__label">Visual & Editing Style</div>
                <p style={{ marginTop: 6, fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  {dna.visualStyleNotes ||
                    'Add framing, color grading, caption placement, and B-roll pacing cues to keep every Reel unmistakable.'}
                </p>
              </div>
              <hr className="ux-divider" />
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div className="ux-focal-stat__label">Weekly Cadence Target</div>
                  <div className="ux-meta-quiet" style={{ marginTop: 4 }}>
                    Synced live with Content Calendar
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span className="ux-sub-numeral" style={{ color: 'var(--branch-accent)' }}>
                    {dna.postingCadenceTarget}
                  </span>
                  <span className="ux-meta-quiet font-mono">Reels / wk</span>
                </div>
              </div>
            </div>
            <div className="ux-card__footer">
              <span className="ux-meta-quiet">Guides Script Studio & Calendar</span>
              <Button variant="outline" size="xs" onClick={openPersonalizeModal}>
                Adjust Style & Cadence
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CONTENT PILLARS */}
      {activeTab === 'pillars' && (
        <>
          {dna.contentPillars.length === 0 ? (
            <EmptyState
              icon={<Layers size={22} aria-hidden="true" />}
              title="No content pillars defined yet"
              description="Define 3–4 repeatable Reel themes so your audience immediately knows why to follow."
              action={
                <Button variant="primary" size="sm" onClick={openNewPillarModal}>
                  Create First Pillar
                </Button>
              }
            />
          ) : (
            <div className="ux-grid-2">
              {dna.contentPillars.map((pillar, idx) => {
                const color = pillar.color || PILLAR_PALETTE[idx % PILLAR_PALETTE.length];
                return (
                  <div
                    key={pillar.id}
                    className="ux-card ux-card--interactive"
                    style={{ borderTop: `3px solid ${color}` }}
                    onClick={() => openEditPillarModal(pillar)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 14,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <span className="ux-kicker" style={{ color }}>
                          PILLAR 0{idx + 1}
                        </span>
                        <h3
                          className="font-display"
                          style={{ fontSize: 19, fontWeight: 700, marginTop: 6, lineHeight: 1.2 }}
                        >
                          {pillar.name || 'Untitled Pillar'}
                        </h3>
                      </div>
                      <span
                        className="ux-sub-numeral"
                        style={{ color, flexShrink: 0 }}
                      >
                        {pillar.targetPercent}%
                      </span>
                    </div>

                    {pillar.description && (
                      <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                        {pillar.description}
                      </p>
                    )}

                    {pillar.exampleTopics.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {pillar.exampleTopics.map((topic) => (
                          <Badge key={topic} tone="neutral" size="sm">
                            {topic}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <div className="ux-card__footer">
                      <span className="ux-meta-quiet">
                        {pillar.exampleTopics.length} example topics
                      </span>
                      <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="outline"
                          size="xs"
                          leftIcon={<Edit3 size={12} aria-hidden="true" />}
                          onClick={() => openEditPillarModal(pillar)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          aria-label={`Remove ${pillar.name}`}
                          onClick={() => handleDeletePillar(pillar.id)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 3: HOOKS & HASHTAGS */}
      {activeTab === 'hooks' && (
        <div className="ux-grid-2">
          {/* Winning Hook Patterns */}
          <div className="ux-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span className="ux-kicker">WINNING HOOK PATTERNS</span>
              <span className="ux-meta-quiet font-mono">{dna.hookPatterns.length} saved</span>
            </div>

            {dna.hookPatterns.length === 0 ? (
              <p className="ux-meta-quiet">
                No hook patterns yet. Add your favorite opening formulas or run Re-Analyze.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {dna.hookPatterns.map((pattern) => {
                  const isCopied = copiedHook === pattern;
                  return (
                    <div
                      key={pattern}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span className="ux-quote--card" style={{ fontSize: 17.5 }}>
                        “{pattern}”
                      </span>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => handleCopyHookPattern(pattern)}
                          aria-label="Copy hook pattern"
                        >
                          {isCopied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => handleRemoveHookPattern(pattern)}
                          aria-label="Remove hook pattern"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top Hashtags */}
          <div className="ux-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span className="ux-kicker">
                SIGNATURE HASHTAG CLUSTER
              </span>
              <Button
                variant="outline"
                size="xs"
                disabled={dna.topHashtags.length === 0}
                leftIcon={
                  copiedTags ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />
                }
                onClick={handleCopyAllHashtags}
              >
                {copiedTags ? 'Copied' : 'Copy All'}
              </Button>
            </div>

            {dna.topHashtags.length === 0 ? (
              <p className="ux-meta-quiet">
                No hashtags saved yet. Add niche tags to auto-fill Script Studio captions.
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {dna.topHashtags.map((tag) => (
                  <span
                    key={tag}
                    className="ui-badge ui-badge--brand ui-badge--md"
                    style={{ gap: 7, padding: '6px 12px' }}
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveHashtag(tag)}
                      aria-label={`Remove ${tag}`}
                      style={{
                        border: 0,
                        background: 'transparent',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        padding: 0,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="ux-card__footer">
              <span className="ux-meta-quiet">Auto-injected into new Reel scripts</span>
              <Button variant="outline" size="xs" onClick={() => setAddTagsOpen(true)}>
                + Add Tags
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          LAYER 3 — ON-DEMAND EDITING MODALS
         ============================================================ */}
      <NativeDialog
        open={editIdentityOpen}
        onClose={() => setEditIdentityOpen(false)}
        title="Personalize Brand DNA"
        subtitle="Tune your positioning, editorial tone, visual direction, and weekly posting cadence."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditIdentityOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              leftIcon={<Save size={14} aria-hidden="true" />}
              onClick={handleSaveIdentity}
            >
              Save Personalization
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveIdentity} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="ui-field">
              <span className="ui-label">Primary Niche</span>
              <input
                className="ui-input"
                value={identityDraft.niche}
                onChange={(e) => setIdentityDraft((d) => ({ ...d, niche: e.target.value }))}
                placeholder="e.g., Filmmaking & Creator Growth"
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Sub-Niche</span>
              <input
                className="ui-input"
                value={identityDraft.subNiche}
                onChange={(e) => setIdentityDraft((d) => ({ ...d, subNiche: e.target.value }))}
                placeholder="e.g., Solo Short-Form Lighting & Editing"
              />
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Value Proposition</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={identityDraft.valueProposition}
              onChange={(e) => setIdentityDraft((d) => ({ ...d, valueProposition: e.target.value }))}
              placeholder="What transformation or payoff does a follower get?"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="ui-field">
              <span className="ui-label">Target Audience</span>
              <input
                className="ui-input"
                value={identityDraft.targetAudience}
                onChange={(e) => setIdentityDraft((d) => ({ ...d, targetAudience: e.target.value }))}
                placeholder="Who stops scrolling for your Reels?"
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Tone of Voice</span>
              <input
                className="ui-input"
                value={identityDraft.toneOfVoice}
                onChange={(e) => setIdentityDraft((d) => ({ ...d, toneOfVoice: e.target.value }))}
                placeholder="Direct, tactical, cinematic, zero-fluff"
              />
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Visual Style & Editing Notes</span>
            <textarea
              className="ui-textarea"
              rows={3}
              value={identityDraft.visualStyleNotes}
              onChange={(e) => setIdentityDraft((d) => ({ ...d, visualStyleNotes: e.target.value }))}
              placeholder="Framing, color grade, caption placement, B-roll rhythm..."
            />
          </label>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="ui-label">Weekly Posting Cadence Target</span>
              <span className="font-mono tabular-nums" style={{ fontWeight: 700, fontSize: 16 }}>
                {identityDraft.postingCadenceTarget} / week
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={14}
              value={identityDraft.postingCadenceTarget}
              onChange={(e) =>
                setIdentityDraft((d) => ({ ...d, postingCadenceTarget: Number(e.target.value) }))
              }
              aria-label="Weekly posting cadence"
            />
          </div>
        </form>
      </NativeDialog>

      {/* Pillar Add / Edit Dialog */}
      <NativeDialog
        open={Boolean(editingPillar)}
        onClose={() => setEditingPillar(null)}
        title={isNewPillar ? 'Add Content Pillar' : 'Edit Content Pillar'}
        subtitle="Define this theme's share of your weekly feed and example Reel angles."
        size="md"
        footer={
          editingPillar && (
            <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8 }}>
              {!isNewPillar ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleDeletePillar(editingPillar.id)}
                >
                  Delete
                </Button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="ghost" size="sm" onClick={() => setEditingPillar(null)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" loading={saving} onClick={handleSavePillar}>
                  Save Pillar
                </Button>
              </div>
            </div>
          )
        }
      >
        {editingPillar && (
          <form onSubmit={handleSavePillar} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 12 }}>
              <label className="ui-field">
                <span className="ui-label">Pillar Name *</span>
                <input
                  className="ui-input"
                  required
                  value={editingPillar.name}
                  onChange={(e) =>
                    setEditingPillar({ ...editingPillar, name: e.target.value })
                  }
                  placeholder="e.g., Cinematic Tutorials"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Mix Share (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="ui-input tabular-nums"
                  value={editingPillar.targetPercent}
                  onChange={(e) =>
                    setEditingPillar({
                      ...editingPillar,
                      targetPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>
            </div>

            <div className="ui-field">
              <span className="ui-label">Accent Color</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {PILLAR_PALETTE.map((swatch) => {
                  const selected = editingPillar.color === swatch;
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setEditingPillar({ ...editingPillar, color: swatch })}
                      aria-label={`Select color ${swatch}`}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: swatch,
                        border: selected ? '2px solid #ffffff' : '2px solid transparent',
                        boxShadow: selected ? `0 0 0 2px ${swatch}` : 'none',
                        cursor: 'pointer',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <label className="ui-field">
              <span className="ui-label">Description</span>
              <textarea
                className="ui-textarea"
                rows={2}
                value={editingPillar.description}
                onChange={(e) =>
                  setEditingPillar({ ...editingPillar, description: e.target.value })
                }
                placeholder="What does this pillar teach, prove, or entertain?"
              />
            </label>

            <div className="ui-field">
              <span className="ui-label">Example Topics</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                {editingPillar.exampleTopics.map((topic) => (
                  <span key={topic} className="ui-badge ui-badge--neutral ui-badge--sm" style={{ gap: 6 }}>
                    {topic}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPillar({
                          ...editingPillar,
                          exampleTopics: editingPillar.exampleTopics.filter((t) => t !== topic),
                        })
                      }
                      style={{ border: 0, background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="ui-input"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTopicToEditingPillar();
                    }
                  }}
                  placeholder="Type a topic + press Enter"
                />
                <Button variant="outline" size="sm" onClick={addTopicToEditingPillar}>
                  Add
                </Button>
              </div>
            </div>
          </form>
        )}
      </NativeDialog>

      {/* Add Hook Pattern Modal */}
      <NativeDialog
        open={addHookOpen}
        onClose={() => setAddHookOpen(false)}
        title="Add Winning Hook Pattern"
        subtitle="Reusable opening formula injected into Script Studio and AI Idea Generation."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAddHookOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={saving} onClick={handleAddHookPattern}>
              Save Pattern
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddHookPattern}>
          <label className="ui-field">
            <span className="ui-label">Opening Hook Formula *</span>
            <textarea
              className="ui-textarea"
              rows={3}
              required
              value={newHookPattern}
              onChange={(e) => setNewHookPattern(e.target.value)}
              placeholder='e.g., "Stop doing [X] if you want [Y] in under 30 days..."'
              autoFocus
            />
          </label>
        </form>
      </NativeDialog>

      {/* Add Hashtags Modal */}
      <NativeDialog
        open={addTagsOpen}
        onClose={() => setAddTagsOpen(false)}
        title="Add Signature Hashtags"
        subtitle="Space or comma separated tags saved to your Brand DNA cluster."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAddTagsOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={saving} onClick={handleAddHashtags}>
              Add Hashtags
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddHashtags}>
          <label className="ui-field">
            <span className="ui-label">Hashtags</span>
            <input
              className="ui-input"
              required
              value={newHashtagsInput}
              onChange={(e) => setNewHashtagsInput(e.target.value)}
              placeholder="#reels #filmmaking #creatorworkflow"
              autoFocus
            />
          </label>
        </form>
      </NativeDialog>
    </div>
  );
}
