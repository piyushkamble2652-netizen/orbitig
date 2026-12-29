import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Flame,
  Lightbulb,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { IdeaStatus, ReelIdea, ScriptDoc } from '@shared/types';
import { api } from '@client/lib/api';
import { formatShortDate } from '@client/lib/format';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  Button,
  EmptyState,
  LayerTabs,
  NativeDialog,
  type BadgeTone,
} from '@client/components/ui/Primitives';

const STATUS_OPTIONS: Array<{ value: IdeaStatus; label: string }> = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'shortlisted', label: 'Approved' },
  { value: 'scripted', label: 'Scripted' },
  { value: 'archived', label: 'Archived' },
];

function getStatusMeta(status: IdeaStatus): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'shortlisted':
      return { label: 'Approved', tone: 'warning' };
    case 'scripted':
      return { label: 'Scripted', tone: 'success' };
    case 'archived':
      return { label: 'Archived', tone: 'neutral' };
    default:
      return { label: 'Backlog', tone: 'neutral' };
  }
}

function getScoreColor(score: number): string {
  if (score >= 85) return 'var(--atmo-signal-gold-ink, var(--tone-viral-text))';
  if (score >= 70) return 'var(--atmo-signal-emerald-ink, var(--accent-emerald))';
  if (score >= 50) return 'var(--branch-accent-ink, var(--tone-info-text))';
  return 'var(--text-secondary)';
}

function getPriorityAccent(priority: ReelIdea['priority']): string {
  if (priority === 'high') return 'var(--atmo-signal-coral-ink, var(--accent-pink))';
  if (priority === 'medium') return 'var(--atmo-signal-gold-ink, var(--accent-amber))';
  return 'var(--text-muted)';
}

interface IdeaFormState {
  title: string;
  hook: string;
  angle: string;
  pillarName: string;
  format: string;
  effort: ReelIdea['effort'];
  priority: ReelIdea['priority'];
  potentialScore: number;
  status: IdeaStatus;
  notes: string;
}

export function IdeasView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [ideas, setIdeas] = useState<ReelIdea[]>([]);
  const [scriptByIdeaId, setScriptByIdeaId] = useState<Record<string, ScriptDoc>>({});
  const [loading, setLoading] = useState(true);

  // Layer 1 & 2 filters
  const [pillarFilter, setPillarFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | IdeaStatus>('all');
  const [sortBy, setSortBy] = useState<'score' | 'newest'>('score');

  // Action states
  const [promotingId, setPromotingId] = useState<string | null>(null);

  // Layer 3 — "+ New Idea" modal
  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState<IdeaFormState>(() => ({
    title: '',
    hook: '',
    angle: '',
    pillarName: hub.brandDna.contentPillars[0]?.name ?? '',
    format: 'Talking Head + B-Roll',
    effort: 'medium',
    priority: 'high',
    potentialScore: 84,
    status: 'backlog',
    notes: '',
  }));
  const [savingNew, setSavingNew] = useState(false);

  // Layer 3 — Idea Detail & Edit modal
  const [editingIdea, setEditingIdea] = useState<ReelIdea | null>(null);
  const [editForm, setEditForm] = useState<IdeaFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingEdit, setDeletingEdit] = useState(false);

  // Layer 3 — "Generate AI Ideas" modal
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPillar, setAiPillar] = useState('');
  const [aiTopicFocus, setAiTopicFocus] = useState('');
  const [aiCount, setAiCount] = useState(4);
  const [generating, setGenerating] = useState(false);

  async function loadIdeas() {
    setLoading(true);
    try {
      const [data, scripts] = await Promise.all([
        api.listIdeas(accountId),
        api.listScripts(accountId).catch(() => [] as ScriptDoc[]),
      ]);
      setIdeas(data);
      const map: Record<string, ScriptDoc> = {};
      for (const script of scripts) {
        if (script.ideaId && !map[script.ideaId]) {
          map[script.ideaId] = script;
        }
      }
      setScriptByIdeaId(map);
    } catch (err) {
      onShowToast(
        'Could not load Reel Ideas',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadIdeas();
  }, [accountId]);

  useEffect(() => {
    setNewForm((prev) => ({
      ...prev,
      pillarName: prev.pillarName || hub.brandDna.contentPillars[0]?.name || '',
    }));
  }, [hub.brandDna.contentPillars]);

  const pillarColorMap = useMemo(() => {
    const map = new Map<string, string>();
    hub.brandDna.contentPillars.forEach((p) => {
      if (p.name && p.color) map.set(p.name, p.color);
    });
    return map;
  }, [hub.brandDna.contentPillars]);

  const pillarNames = useMemo(() => {
    const set = new Set<string>();
    hub.brandDna.contentPillars.forEach((p) => {
      if (p.name) set.add(p.name);
    });
    ideas.forEach((i) => {
      if (i.pillarName) set.add(i.pillarName);
    });
    return Array.from(set);
  }, [hub.brandDna.contentPillars, ideas]);

  const heroStats = useMemo(() => {
    const active = ideas.filter((i) => i.status !== 'archived');
    const ready = active.filter((i) => i.status !== 'scripted');
    const highPriorityCount = active.filter((i) => i.priority === 'high').length;
    const avgScore =
      active.length > 0
        ? Math.round(active.reduce((sum, i) => sum + i.potentialScore, 0) / active.length)
        : 0;
    const topReadyIdea =
      [...ready].sort((a, b) => b.potentialScore - a.potentialScore)[0] ?? null;
    return {
      readyCount: ready.length,
      totalActive: active.length,
      highPriorityCount,
      avgScore,
      topReadyIdea,
    };
  }, [ideas]);

  const statusTabOptions = useMemo(
    () => [
      { id: 'all' as const, label: 'All', count: ideas.length },
      ...STATUS_OPTIONS.map((opt) => ({
        id: opt.value,
        label: opt.label,
        count: ideas.filter((i) => i.status === opt.value).length,
      })),
    ],
    [ideas]
  );

  const filteredIdeas = useMemo(() => {
    const list = ideas.filter((idea) => {
      if (pillarFilter !== 'all' && idea.pillarName !== pillarFilter) return false;
      if (statusFilter !== 'all' && idea.status !== statusFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'score') return b.potentialScore - a.potentialScore;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [ideas, pillarFilter, statusFilter, sortBy]);

  function openNewModal() {
    setNewForm({
      title: '',
      hook: '',
      angle: '',
      pillarName:
        pillarFilter !== 'all'
          ? pillarFilter
          : hub.brandDna.contentPillars[0]?.name ?? '',
      format: 'Talking Head + B-Roll',
      effort: 'medium',
      priority: 'high',
      potentialScore: 84,
      status: 'backlog',
      notes: '',
    });
    setNewOpen(true);
  }

  function openEditModal(idea: ReelIdea) {
    setEditingIdea(idea);
    setEditForm({
      title: idea.title,
      hook: idea.hook,
      angle: idea.angle,
      pillarName: idea.pillarName,
      format: idea.format,
      effort: idea.effort,
      priority: idea.priority,
      potentialScore: idea.potentialScore,
      status: idea.status,
      notes: idea.notes,
    });
  }

  function closeEditModal() {
    setEditingIdea(null);
    setEditForm(null);
  }

  async function handleCreateIdea(e: React.FormEvent) {
    e.preventDefault();
    if (!newForm.title.trim()) {
      onShowToast('Idea title is required', 'warning');
      return;
    }
    setSavingNew(true);
    try {
      await api.createIdea(accountId, {
        title: newForm.title.trim(),
        hook: newForm.hook.trim(),
        angle: newForm.angle.trim(),
        pillarName: newForm.pillarName || hub.brandDna.contentPillars[0]?.name || 'General',
        format: newForm.format.trim() || 'Reel',
        effort: newForm.effort,
        priority: newForm.priority,
        potentialScore: Math.max(1, Math.min(100, Number(newForm.potentialScore) || 75)),
        status: newForm.status,
        notes: newForm.notes.trim(),
      });
      setNewOpen(false);
      await loadIdeas();
      await onRefreshHub();
      onShowToast('Reel idea added', 'success');
    } catch (err) {
      onShowToast(
        'Could not create idea',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingNew(false);
    }
  }

  async function handleSaveEdit(e?: React.FormEvent): Promise<boolean> {
    if (e) e.preventDefault();
    if (!editingIdea || !editForm) return false;
    if (!editForm.title.trim()) {
      onShowToast('Idea title is required', 'warning');
      return false;
    }
    setSavingEdit(true);
    try {
      const updated = await api.updateIdea(editingIdea.id, {
        title: editForm.title.trim(),
        hook: editForm.hook.trim(),
        angle: editForm.angle.trim(),
        pillarName: editForm.pillarName || 'General',
        format: editForm.format.trim() || 'Reel',
        effort: editForm.effort,
        priority: editForm.priority,
        potentialScore: Math.max(1, Math.min(100, Number(editForm.potentialScore) || 75)),
        status: editForm.status,
        notes: editForm.notes.trim(),
      });
      setIdeas((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      await onRefreshHub();
      closeEditModal();
      onShowToast('Idea updated', 'success');
      return true;
    } catch (err) {
      onShowToast(
        'Failed to update idea',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
      return false;
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteEditingIdea() {
    if (!editingIdea) return;
    setDeletingEdit(true);
    try {
      await api.deleteIdea(editingIdea.id);
      setIdeas((prev) => prev.filter((it) => it.id !== editingIdea.id));
      await onRefreshHub();
      closeEditModal();
      onShowToast('Idea removed', 'info');
    } catch (err) {
      onShowToast(
        'Failed to delete idea',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setDeletingEdit(false);
    }
  }

  async function handleGenerateAiIdeas(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    try {
      const created = await api.generateIdeas(accountId, {
        count: aiCount,
        pillarName: aiPillar || undefined,
        topicFocus: aiTopicFocus.trim() || undefined,
        includeOutliers: true,
      });
      setAiOpen(false);
      setAiTopicFocus('');
      await loadIdeas();
      await onRefreshHub();
      onShowToast(
        `Generated ${created.length} Brand-DNA ideas`,
        'success',
        `Grounded in ${hub.brandDna.niche || 'your niche'} & top outlier patterns.`
      );
    } catch (err) {
      onShowToast(
        'AI idea generation failed',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleWriteScript(idea: ReelIdea) {
    setPromotingId(idea.id);
    try {
      const script = await api.promoteIdeaToScript(idea.id);
      await onRefreshHub();
      onShowToast(
        'Promoted to Script Studio',
        'success',
        `Opening "${script.title}" in Script Studio.`
      );
      onNavigateBranch('scripts', script.id);
    } catch (err) {
      onShowToast(
        'Could not promote idea to script',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setPromotingId(null);
    }
  }

  return (
    <div className="ux-stack">
      {/* Layer 1 — Calm Spotlight Hero */}
      <section className="ux-hero" aria-label="Concept pipeline overview">
        <div className="ux-hero__top">
          <div className="ux-kicker">
            <Flame size={13} aria-hidden="true" />
            <span>
              CONCEPT PIPELINE
              {hub.brandDna.niche ? ` · ${hub.brandDna.niche}` : ''}
            </span>
          </div>

          <div className="ux-hero__actions">
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Plus size={15} aria-hidden="true" />}
              onClick={openNewModal}
            >
              New Idea
            </Button>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Sparkles size={15} aria-hidden="true" />}
              onClick={() => {
                setAiPillar(pillarFilter !== 'all' ? pillarFilter : '');
                setAiOpen(true);
              }}
            >
              Generate AI Ideas
            </Button>
          </div>
        </div>

        <div className="ux-focal-row">
          <div className="ux-focal-group">
            <div className="ux-focal-stat">
              <div className="ux-hero-numeral tabular-nums">{heroStats.readyCount}</div>
              <span className="ux-focal-stat__label">Ideas Ready to Script</span>
            </div>

            <div className="ux-focal-stat">
              <div
                className="ux-sub-numeral tabular-nums"
                style={{ color: 'var(--atmo-signal-gold-ink, var(--accent-amber))' }}
              >
                {heroStats.highPriorityCount}
              </div>
              <span className="ux-focal-stat__label">High Priority</span>
            </div>

            {heroStats.avgScore > 0 && (
              <div className="ux-focal-stat">
                <div
                  className="ux-sub-numeral tabular-nums"
                  style={{ color: 'var(--atmo-signal-emerald-ink, var(--accent-emerald))' }}
                >
                  {heroStats.avgScore}
                </div>
                <span className="ux-focal-stat__label">Avg Viral Score</span>
              </div>
            )}
          </div>

          {heroStats.topReadyIdea && (
            <div
              style={{
                maxWidth: 380,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <span className="ux-kicker ux-kicker--muted">
                Top Unscripted · Score {heroStats.topReadyIdea.potentialScore}
              </span>
              <p
                className="ux-serif-accent"
                style={{
                  fontSize: 17.5,
                  lineHeight: 1.35,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {heroStats.topReadyIdea.hook
                  ? `“${heroStats.topReadyIdea.hook}”`
                  : heroStats.topReadyIdea.title}
              </p>
            </div>
          )}
        </div>

        {/* Clean Minimal Pillar Filter Chips */}
        {pillarNames.length > 0 && (
          <div
            className="ux-chip-row"
            role="group"
            aria-label="Filter by content pillar"
            style={{
              paddingTop: 18,
              borderTop: '1px solid var(--atmo-hairline-faint, var(--border-subtle))',
            }}
          >
            <button
              type="button"
              className={`ux-chip ${pillarFilter === 'all' ? 'ux-chip--active' : ''}`}
              aria-pressed={pillarFilter === 'all'}
              onClick={() => setPillarFilter('all')}
            >
              All Pillars
            </button>
            {pillarNames.map((pillar) => {
              const active = pillarFilter === pillar;
              const dotColor = pillarColorMap.get(pillar);
              return (
                <button
                  key={pillar}
                  type="button"
                  className={`ux-chip ${active ? 'ux-chip--active' : ''}`}
                  aria-pressed={active}
                  onClick={() => setPillarFilter(active ? 'all' : pillar)}
                >
                  {dotColor && (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: dotColor,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span>{pillar}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Layer 2 — Quiet Status Switcher & Breathing Idea Cards */}
      <section className="ux-section" aria-label="Idea concepts">
        <div className="ux-layer-bar">
          <LayerTabs
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusTabOptions}
            ariaLabel="Filter ideas by status"
          />

          <div className="ux-chip-row" role="group" aria-label="Sort ideas">
            <button
              type="button"
              className={`ux-chip ${sortBy === 'score' ? 'ux-chip--active' : ''}`}
              aria-pressed={sortBy === 'score'}
              onClick={() => setSortBy('score')}
            >
              Viral Score
            </button>
            <button
              type="button"
              className={`ux-chip ${sortBy === 'newest' ? 'ux-chip--active' : ''}`}
              aria-pressed={sortBy === 'newest'}
              onClick={() => setSortBy('newest')}
            >
              Newest
            </button>
          </div>
        </div>

        {loading ? (
          <div
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 13.5,
            }}
          >
            Loading concepts…
          </div>
        ) : filteredIdeas.length === 0 ? (
          <EmptyState
            icon={<Lightbulb size={22} aria-hidden="true" />}
            title="No concepts match this view"
            description="Generate fresh ideas grounded in your Brand DNA or capture a new hook to fill your pipeline."
            action={
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <Button variant="secondary" size="sm" onClick={openNewModal}>
                  + New Idea
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Sparkles size={14} aria-hidden="true" />}
                  onClick={() => setAiOpen(true)}
                >
                  Generate AI Ideas
                </Button>
              </div>
            }
          />
        ) : (
          <div className="ux-grid-2">
            {filteredIdeas.map((idea) => {
              const isHighlighted = selectedItemId === idea.id;
              const statusMeta = getStatusMeta(idea.status);
              const scoreColor = getScoreColor(idea.potentialScore);
              const pillarColor = pillarColorMap.get(idea.pillarName);
              const priorityColor = getPriorityAccent(idea.priority);

              return (
                <article
                  key={idea.id}
                  className={`ux-card ux-card--interactive ${
                    isHighlighted ? 'ux-card--accent' : ''
                  }`}
                  style={
                    isHighlighted
                      ? ({ '--card-accent': scoreColor } as React.CSSProperties)
                      : undefined
                  }
                  onClick={() => openEditModal(idea)}
                >
                  {/* Top Row: Oversized Colored Viral Score + Status Pill */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span
                        className="ux-score-giant"
                        style={{ color: scoreColor }}
                        aria-label={`Viral score ${idea.potentialScore} out of 100`}
                      >
                        {idea.potentialScore}
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span
                          className="font-mono"
                          style={{
                            fontSize: 10,
                            letterSpacing: '0.14em',
                            textTransform: 'uppercase',
                            color: 'var(--text-muted)',
                          }}
                        >
                          Viral Score
                        </span>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11.5,
                            color:
                              idea.priority === 'high'
                                ? priorityColor
                                : 'var(--text-muted)',
                            fontWeight: idea.priority === 'high' ? 600 : 500,
                            textTransform: 'capitalize',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: priorityColor,
                            }}
                          />
                          {idea.priority} priority
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Badge tone={statusMeta.tone} size="sm" dot>
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </div>

                  {/* Bold 18px Idea Title */}
                  <h3
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 18,
                      fontWeight: 700,
                      lineHeight: 1.32,
                      letterSpacing: '-0.02em',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {idea.title}
                  </h3>

                  {/* Italic Editorial Serif Hook Preview */}
                  {idea.hook ? (
                    <blockquote
                      className="ux-quote--card"
                      style={{
                        margin: 0,
                        paddingLeft: 14,
                        borderLeft: `2px solid ${pillarColor || scoreColor}`,
                      }}
                    >
                      “{idea.hook}”
                    </blockquote>
                  ) : idea.angle ? (
                    <p
                      style={{
                        fontSize: 13.5,
                        color: 'var(--text-secondary)',
                        lineHeight: 1.55,
                      }}
                    >
                      {idea.angle}
                    </p>
                  ) : null}

                  {/* Quiet Metadata + Unmistakable Write Script CTA */}
                  <div className="ux-card__footer">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '6px 10px',
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="ux-meta-quiet"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '4px 6px',
                        }}
                      >
                        {pillarColor && (
                          <span
                            aria-hidden="true"
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: pillarColor,
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <span>{idea.pillarName || 'General'}</span>
                        <span aria-hidden="true">·</span>
                        <span style={{ textTransform: 'capitalize', whiteSpace: 'nowrap' }}>
                          {idea.effort} effort
                        </span>
                        <span aria-hidden="true">·</span>
                        <span style={{ whiteSpace: 'nowrap' }}>
                          {formatShortDate(idea.createdAt)}
                        </span>
                      </span>

                      <button
                        type="button"
                        className="ui-btn ui-btn--ghost ui-btn--xs"
                        style={{ padding: '0 7px', color: 'var(--text-muted)' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(idea);
                        }}
                        aria-label={`Edit details for ${idea.title}`}
                      >
                        <SlidersHorizontal size={12} aria-hidden="true" />
                        Edit
                      </button>
                    </div>

                    {(() => {
                      const linkedScript = scriptByIdeaId[idea.id];
                      const isScripted = idea.status === 'scripted';
                      const label = linkedScript
                        ? 'Open Script'
                        : isScripted
                          ? 'New Script'
                          : 'Write Script';
                      return (
                        <Button
                          variant={isScripted || linkedScript ? 'outline' : 'secondary'}
                          size="sm"
                          loading={promotingId === idea.id}
                          rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (linkedScript) {
                              onNavigateBranch('scripts', linkedScript.id);
                            } else {
                              void handleWriteScript(idea);
                            }
                          }}
                        >
                          {label}
                        </Button>
                      );
                    })()}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Layer 3 — "+ New Idea" Creation Modal */}
      <NativeDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Reel Idea"
        subtitle="Capture the concept, opening hook, and viral score before moving into Script Studio."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={savingNew}
              onClick={handleCreateIdea}
            >
              Save Idea
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleCreateIdea}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Concept Title *</span>
            <input
              className="ui-input"
              required
              value={newForm.title}
              onChange={(e) => setNewForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g., 3 Lighting Tweaks That Instantly Fix Flat Reels"
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Opening Hook (0–3s)</span>
            <input
              className="ui-input"
              value={newForm.hook}
              onChange={(e) => setNewForm((f) => ({ ...f, hook: e.target.value }))}
              placeholder="Your phone camera isn't bad — your key light is 18 inches too high."
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Angle / Core Payoff</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={newForm.angle}
              onChange={(e) => setNewForm((f) => ({ ...f, angle: e.target.value }))}
              placeholder="Before/after comparison demonstrating the fix in 25 seconds."
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={newForm.pillarName}
                onChange={(e) => setNewForm((f) => ({ ...f, pillarName: e.target.value }))}
              >
                <option value="">General</option>
                {pillarNames.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Format</span>
              <input
                className="ui-input"
                value={newForm.format}
                onChange={(e) => setNewForm((f) => ({ ...f, format: e.target.value }))}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <label className="ui-field">
              <span className="ui-label">Viral Score (1–100)</span>
              <input
                type="number"
                min={1}
                max={100}
                className="ui-input tabular-nums"
                value={newForm.potentialScore}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, potentialScore: Number(e.target.value) }))
                }
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Effort</span>
              <select
                className="ui-select"
                value={newForm.effort}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, effort: e.target.value as ReelIdea['effort'] }))
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Priority</span>
              <select
                className="ui-select"
                value={newForm.priority}
                onChange={(e) =>
                  setNewForm((f) => ({
                    ...f,
                    priority: e.target.value as ReelIdea['priority'],
                  }))
                }
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Production Notes</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={newForm.notes}
              onChange={(e) => setNewForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="B-roll references, props, or CTA direction..."
            />
          </label>
        </form>
      </NativeDialog>

      {/* Layer 3 — Full Idea Detail, Status & Notes Editor Modal */}
      <NativeDialog
        open={Boolean(editingIdea && editForm)}
        onClose={closeEditModal}
        title={editingIdea ? editingIdea.title : 'Idea Details'}
        subtitle={
          editingIdea
            ? `Added ${formatShortDate(editingIdea.createdAt)} · Updated ${formatShortDate(editingIdea.updatedAt)}`
            : undefined
        }
        size="md"
        footer={
          editingIdea ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                width: '100%',
                flexWrap: 'wrap',
              }}
            >
              <Button
                variant="danger"
                size="sm"
                loading={deletingEdit}
                leftIcon={<Trash2 size={14} aria-hidden="true" />}
                onClick={handleDeleteEditingIdea}
              >
                Delete
              </Button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {(() => {
                  const linkedScript = scriptByIdeaId[editingIdea.id];
                  const isScripted = editingIdea.status === 'scripted';
                  const label = linkedScript
                    ? 'Open Script'
                    : isScripted
                      ? 'New Script'
                      : 'Write Script';
                  return (
                    <Button
                      variant={isScripted || linkedScript ? 'outline' : 'secondary'}
                      size="sm"
                      loading={promotingId === editingIdea.id}
                      rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                      onClick={async () => {
                        const target = editingIdea;
                        const saved = await handleSaveEdit();
                        if (saved) {
                          if (linkedScript) {
                            onNavigateBranch('scripts', linkedScript.id);
                          } else {
                            await handleWriteScript(target);
                          }
                        }
                      }}
                    >
                      {label}
                    </Button>
                  );
                })()}
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingEdit}
                  onClick={() => void handleSaveEdit()}
                >
                  Save Changes
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {editForm && (
          <form
            onSubmit={handleSaveEdit}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <label className="ui-field">
              <span className="ui-label">Concept Title *</span>
              <input
                className="ui-input"
                required
                value={editForm.title}
                onChange={(e) =>
                  setEditForm((f) => (f ? { ...f, title: e.target.value } : f))
                }
              />
            </label>

            <label className="ui-field">
              <span className="ui-label">Opening Hook (0–3s)</span>
              <textarea
                className="ui-textarea"
                rows={2}
                value={editForm.hook}
                onChange={(e) =>
                  setEditForm((f) => (f ? { ...f, hook: e.target.value } : f))
                }
                placeholder="First line spoken to stop the scroll..."
              />
            </label>

            <label className="ui-field">
              <span className="ui-label">Angle / Core Payoff</span>
              <textarea
                className="ui-textarea"
                rows={2}
                value={editForm.angle}
                onChange={(e) =>
                  setEditForm((f) => (f ? { ...f, angle: e.target.value } : f))
                }
                placeholder="Why this concept resonates and pays off..."
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="ui-field">
                <span className="ui-label">Status</span>
                <select
                  className="ui-select"
                  value={editForm.status}
                  onChange={(e) =>
                    setEditForm((f) =>
                      f ? { ...f, status: e.target.value as IdeaStatus } : f
                    )
                  }
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ui-field">
                <span className="ui-label">Content Pillar</span>
                <select
                  className="ui-select"
                  value={editForm.pillarName}
                  onChange={(e) =>
                    setEditForm((f) => (f ? { ...f, pillarName: e.target.value } : f))
                  }
                >
                  <option value="">General</option>
                  {pillarNames.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <label className="ui-field">
                <span className="ui-label">Viral Score</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="ui-input tabular-nums"
                  value={editForm.potentialScore}
                  onChange={(e) =>
                    setEditForm((f) =>
                      f ? { ...f, potentialScore: Number(e.target.value) } : f
                    )
                  }
                />
              </label>

              <label className="ui-field">
                <span className="ui-label">Effort</span>
                <select
                  className="ui-select"
                  value={editForm.effort}
                  onChange={(e) =>
                    setEditForm((f) =>
                      f ? { ...f, effort: e.target.value as ReelIdea['effort'] } : f
                    )
                  }
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>

              <label className="ui-field">
                <span className="ui-label">Priority</span>
                <select
                  className="ui-select"
                  value={editForm.priority}
                  onChange={(e) =>
                    setEditForm((f) =>
                      f
                        ? { ...f, priority: e.target.value as ReelIdea['priority'] }
                        : f
                    )
                  }
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </label>
            </div>

            <label className="ui-field">
              <span className="ui-label">Format</span>
              <input
                className="ui-input"
                value={editForm.format}
                onChange={(e) =>
                  setEditForm((f) => (f ? { ...f, format: e.target.value } : f))
                }
              />
            </label>

            <label className="ui-field">
              <span className="ui-label">Notes</span>
              <textarea
                className="ui-textarea"
                rows={3}
                value={editForm.notes}
                onChange={(e) =>
                  setEditForm((f) => (f ? { ...f, notes: e.target.value } : f))
                }
                placeholder="Shot list hints, references, props, or CTA angle..."
              />
            </label>
          </form>
        )}
      </NativeDialog>

      {/* Layer 3 — "Generate AI Ideas" Modal */}
      <NativeDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title="Generate Brand-DNA Ideas"
        subtitle={`Grounded in ${hub.brandDna.niche || 'your niche'}, tone of voice, and top-performing outlier patterns.`}
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAiOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={generating}
              leftIcon={<Sparkles size={14} aria-hidden="true" />}
              onClick={handleGenerateAiIdeas}
            >
              Generate {aiCount} Ideas
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleGenerateAiIdeas}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Focus Content Pillar (optional)</span>
            <select
              className="ui-select"
              value={aiPillar}
              onChange={(e) => setAiPillar(e.target.value)}
            >
              <option value="">Balanced across all Brand DNA pillars</option>
              {pillarNames.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <label className="ui-field">
            <span className="ui-label">Topic / Trend Focus (optional)</span>
            <input
              className="ui-input"
              value={aiTopicFocus}
              onChange={(e) => setAiTopicFocus(e.target.value)}
              placeholder="e.g., beginner mistakes, behind-the-scenes gear, workflow hacks"
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Number of Ideas</span>
            <input
              type="number"
              min={1}
              max={10}
              className="ui-input tabular-nums"
              value={aiCount}
              onChange={(e) =>
                setAiCount(Math.max(1, Math.min(10, Number(e.target.value) || 4)))
              }
            />
          </label>
        </form>
      </NativeDialog>
    </div>
  );
}
