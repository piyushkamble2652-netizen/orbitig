import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ExternalLink,
  FileText,
  Kanban,
  LayoutGrid,
  MapPin,
  Music,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type { DraftCard, DraftChecklistItem, DraftStage, ScriptDoc } from '@shared/types';
import { api } from '@client/lib/api';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  Button,
  EmptyState,
  LayerTabs,
  NativeDialog,
} from '@client/components/ui/Primitives';

type BoardMode = 'focused' | 'full';

interface StageConfig {
  id: DraftStage;
  label: string;
  shortLabel: string;
  accent: string;
}

const STAGES: StageConfig[] = [
  { id: 'idea', label: 'Idea', shortLabel: 'Idea', accent: 'var(--accent-amber)' },
  { id: 'scripted', label: 'Scripted', shortLabel: 'Scripted', accent: 'var(--accent-indigo)' },
  { id: 'filming', label: 'Filming', shortLabel: 'Filming', accent: 'var(--accent-pink)' },
  { id: 'editing', label: 'Editing', shortLabel: 'Editing', accent: 'var(--accent-violet)' },
  { id: 'ready', label: 'Ready', shortLabel: 'Ready', accent: 'var(--accent-cyan)' },
  { id: 'posted', label: 'Posted', shortLabel: 'Posted', accent: 'var(--accent-emerald)' },
];

const STAGE_MAP: Record<DraftStage, StageConfig> = {
  idea: STAGES[0],
  scripted: STAGES[1],
  filming: STAGES[2],
  editing: STAGES[3],
  ready: STAGES[4],
  posted: STAGES[5],
};

interface FocusedLane {
  id: 'up-next' | 'in-production' | 'ready-to-ship';
  title: string;
  subtitle: string;
  kicker: string;
  stages: DraftStage[];
  defaultNewStage: DraftStage;
  accent: string;
}

const FOCUSED_LANES: FocusedLane[] = [
  {
    id: 'up-next',
    title: 'Up Next',
    subtitle: 'Idea & Scripted',
    kicker: 'CONCEPT · SCRIPT',
    stages: ['idea', 'scripted'],
    defaultNewStage: 'idea',
    accent: 'var(--accent-amber)',
  },
  {
    id: 'in-production',
    title: 'In Production',
    subtitle: 'Filming & Editing',
    kicker: 'SHOOT · CUT',
    stages: ['filming', 'editing'],
    defaultNewStage: 'filming',
    accent: 'var(--accent-pink)',
  },
  {
    id: 'ready-to-ship',
    title: 'Ready to Ship',
    subtitle: 'Ready & Posted',
    kicker: 'PUBLISH · LIVE',
    stages: ['ready', 'posted'],
    defaultNewStage: 'ready',
    accent: 'var(--accent-emerald)',
  },
];

const DEFAULT_CHECKLIST: DraftChecklistItem[] = [
  { id: 'chk-hook', label: 'Record 2–3 opening hook takes', done: false },
  { id: 'chk-broll', label: 'Capture B-roll & visual cutaways', done: false },
  { id: 'chk-captions', label: 'Burn safe-zone on-screen captions', done: false },
  { id: 'chk-cover', label: 'Design Reel cover & verify audio mix', done: false },
];

function formatDateBadge(iso: string | null | undefined): string {
  if (!iso) return '';
  const dateOnly = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    const [y, m, d] = dateOnly.split('-').map(Number);
    const localDate = new Date(y, m - 1, d);
    return localDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function extractMetaField(notes: string, prefix: string): string {
  const regex = new RegExp(`^${prefix}:\\s*(.*)$`, 'im');
  const match = notes.match(regex);
  return match ? match[1].trim() : '';
}

function stripMetaFields(notes: string): string {
  return notes
    .replace(/^Cover Text:.*$/gim, '')
    .replace(/^Posted Permalink:.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function composeNotesWithMeta(plainNotes: string, coverText: string, permalink: string): string {
  const lines: string[] = [];
  if (coverText.trim()) lines.push(`Cover Text: ${coverText.trim()}`);
  if (permalink.trim()) lines.push(`Posted Permalink: ${permalink.trim()}`);
  if (plainNotes.trim()) lines.push(plainNotes.trim());
  return lines.join('\n');
}

export function DraftsPipelineView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [drafts, setDrafts] = useState<DraftCard[]>([]);
  const [scripts, setScripts] = useState<ScriptDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [boardMode, setBoardMode] = useState<BoardMode>('focused');
  const [pillarFilter, setPillarFilter] = useState<string>('all');

  // Layer 3 — Production Drawer state
  const [activeDraft, setActiveDraft] = useState<DraftCard | null>(null);
  const [coverText, setCoverText] = useState('');
  const [postedPermalink, setPostedPermalink] = useState('');
  const [plainNotes, setPlainNotes] = useState('');
  const [newCheckLabel, setNewCheckLabel] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  // Layer 3 — New Draft Modal state
  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPillar, setNewPillar] = useState(hub.brandDna.contentPillars[0]?.name ?? '');
  const [newStage, setNewStage] = useState<DraftStage>('idea');
  const [newDate, setNewDate] = useState('');
  const [creating, setCreating] = useState(false);

  function openDraftDetail(draft: DraftCard) {
    setActiveDraft({ ...draft, checklist: draft.checklist.map((c) => ({ ...c })) });
    setCoverText(extractMetaField(draft.notes || '', 'Cover Text'));
    setPostedPermalink(extractMetaField(draft.notes || '', 'Posted Permalink'));
    setPlainNotes(stripMetaFields(draft.notes || ''));
    setNewCheckLabel('');
  }

  function openNewDraftModal(presetStage: DraftStage = 'idea') {
    setNewStage(presetStage);
    setNewPillar(
      pillarFilter !== 'all'
        ? pillarFilter
        : hub.brandDna.contentPillars[0]?.name ?? ''
    );
    setNewTitle('');
    setNewDate('');
    setNewOpen(true);
  }

  async function loadAll() {
    setLoading(true);
    try {
      const [draftList, scriptList] = await Promise.all([
        api.listDrafts(accountId),
        api.listScripts(accountId),
      ]);
      setDrafts(draftList);
      setScripts(scriptList);
      if (selectedItemId) {
        const match = draftList.find((d) => d.id === selectedItemId);
        if (match) openDraftDetail(match);
      }
    } catch (err) {
      onShowToast(
        'Could not load drafts pipeline',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [accountId]);

  useEffect(() => {
    if (selectedItemId && drafts.length > 0) {
      const match = drafts.find((d) => d.id === selectedItemId);
      if (match) openDraftDetail(match);
    }
  }, [selectedItemId]);

  const pillarColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pillar of hub.brandDna.contentPillars) {
      map.set(pillar.name.toLowerCase(), pillar.color);
    }
    return map;
  }, [hub.brandDna.contentPillars]);

  function resolvePillarColor(pillarName: string, fallback: string): string {
    if (!pillarName) return fallback;
    return pillarColorMap.get(pillarName.toLowerCase()) || fallback;
  }

  const filteredDrafts = useMemo(() => {
    if (pillarFilter === 'all') return drafts;
    return drafts.filter((d) => d.pillarName === pillarFilter);
  }, [drafts, pillarFilter]);

  const stageCounts = useMemo(() => {
    const counts: Record<DraftStage, number> = {
      idea: 0,
      scripted: 0,
      filming: 0,
      editing: 0,
      ready: 0,
      posted: 0,
    };
    for (const d of filteredDrafts) {
      counts[d.stage] = (counts[d.stage] || 0) + 1;
    }
    return counts;
  }, [filteredDrafts]);

  const activeCount = useMemo(
    () => filteredDrafts.filter((d) => d.stage !== 'posted').length,
    [filteredDrafts]
  );

  const scheduledCount = useMemo(
    () => filteredDrafts.filter((d) => Boolean(d.scheduledDate)).length,
    [filteredDrafts]
  );

  const heroEditorialLine = useMemo(() => {
    if (filteredDrafts.length === 0) {
      return 'Your studio floor is clear — start a Reel draft or promote a script from Script Studio.';
    }
    if (stageCounts.ready > 0) {
      return `${stageCounts.ready} ${stageCounts.ready === 1 ? 'Reel is' : 'Reels are'} ready to publish — open any card to finalize captions & schedule.`;
    }
    const inProd = stageCounts.filming + stageCounts.editing;
    if (inProd > 0) {
      return `${inProd} ${inProd === 1 ? 'Reel is' : 'Reels are'} actively filming or editing — advance cards as each cut wraps.`;
    }
    return `${activeCount} ${activeCount === 1 ? 'concept is' : 'concepts are'} queued up next — click any card to build its shot checklist.`;
  }, [filteredDrafts.length, stageCounts, activeCount]);

  const linkedScript = useMemo(() => {
    if (!activeDraft?.scriptId) return null;
    return scripts.find((s) => s.id === activeDraft.scriptId) ?? null;
  }, [activeDraft?.scriptId, scripts]);

  async function moveStage(draft: DraftCard, direction: -1 | 1) {
    const idx = STAGES.findIndex((s) => s.id === draft.stage);
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= STAGES.length) return;
    const nextStage = STAGES[nextIdx].id;

    setDrafts((prev) =>
      prev.map((d) => (d.id === draft.id ? { ...d, stage: nextStage } : d))
    );
    try {
      const updated = await api.updateDraft(draft.id, { stage: nextStage });
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      await onRefreshHub();
      onShowToast(
        `Moved to ${STAGE_MAP[nextStage].label}`,
        'success',
        draft.title
      );
    } catch (err) {
      await loadAll();
      onShowToast(
        'Could not move draft stage',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handleCreateDraft(e?: React.FormEvent) {
    e?.preventDefault();
    if (!newTitle.trim()) {
      onShowToast('Draft title is required', 'warning');
      return;
    }
    setCreating(true);
    try {
      const created = await api.createDraft(accountId, {
        title: newTitle.trim(),
        pillarName: newPillar || hub.brandDna.contentPillars[0]?.name || 'General',
        stage: newStage,
        scheduledDate: newDate || null,
        checklist: DEFAULT_CHECKLIST.map((item) => ({
          ...item,
          id: `${item.id}-${Date.now()}`,
        })),
      });
      setNewOpen(false);
      setNewTitle('');
      setNewDate('');
      await loadAll();
      await onRefreshHub();
      openDraftDetail(created);
      onShowToast('Draft created', 'success');
    } catch (err) {
      onShowToast(
        'Could not create draft',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setCreating(false);
    }
  }

  function toggleChecklist(id: string) {
    setActiveDraft((prev) =>
      prev
        ? {
            ...prev,
            checklist: prev.checklist.map((item) =>
              item.id === id ? { ...item, done: !item.done } : item
            ),
          }
        : prev
    );
  }

  function addChecklistItem() {
    const label = newCheckLabel.trim();
    if (!label || !activeDraft) return;
    setActiveDraft({
      ...activeDraft,
      checklist: [
        ...activeDraft.checklist,
        { id: `chk-${Date.now()}`, label, done: false },
      ],
    });
    setNewCheckLabel('');
  }

  function removeChecklistItem(id: string) {
    setActiveDraft((prev) =>
      prev
        ? { ...prev, checklist: prev.checklist.filter((item) => item.id !== id) }
        : prev
    );
  }

  async function handleSaveDetail() {
    if (!activeDraft) return;
    setSavingDetail(true);
    try {
      const mergedNotes = composeNotesWithMeta(plainNotes, coverText, postedPermalink);
      const updated = await api.updateDraft(activeDraft.id, {
        title: activeDraft.title.trim() || 'Untitled Draft',
        pillarName: activeDraft.pillarName,
        stage: activeDraft.stage,
        scheduledDate: activeDraft.scheduledDate || null,
        scheduledTime: activeDraft.scheduledTime || null,
        hookPreview: activeDraft.hookPreview,
        caption: activeDraft.caption,
        audioTrack: activeDraft.audioTrack,
        filmingLocation: activeDraft.filmingLocation,
        checklist: activeDraft.checklist,
        notes: mergedNotes,
      });
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setActiveDraft(null);
      await onRefreshHub();
      onShowToast(
        'Draft saved',
        'success',
        updated.scheduledDate
          ? `Synced to Publishing Calendar for ${formatDateBadge(updated.scheduledDate)}.`
          : undefined
      );
    } catch (err) {
      onShowToast(
        'Could not update draft',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingDetail(false);
    }
  }

  async function handleDeleteDraft(draft: DraftCard) {
    try {
      await api.deleteDraft(draft.id);
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      if (activeDraft?.id === draft.id) setActiveDraft(null);
      await onRefreshHub();
      onShowToast('Draft deleted', 'info');
    } catch (err) {
      onShowToast(
        'Failed to delete draft',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  function renderDraftCard(draft: DraftCard) {
    const stageMeta = STAGE_MAP[draft.stage] ?? STAGES[0];
    const stageIndex = STAGES.findIndex((s) => s.id === draft.stage);
    const nextStage = stageIndex < STAGES.length - 1 ? STAGES[stageIndex + 1] : null;
    const prevStage = stageIndex > 0 ? STAGES[stageIndex - 1] : null;
    const pillarAccent = resolvePillarColor(draft.pillarName, stageMeta.accent);
    const doneCount = draft.checklist.filter((c) => c.done).length;
    const totalChecks = draft.checklist.length;
    const allChecksDone = totalChecks > 0 && doneCount === totalChecks;
    const formattedDate = formatDateBadge(draft.scheduledDate);

    return (
      <article
        key={draft.id}
        className="ux-card ux-card--interactive"
        onClick={() => openDraftDetail(draft)}
        style={{
          padding: '18px 18px 16px 21px',
          gap: 14,
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}
      >
        {/* Pillar Color Accent Bar */}
        <span
          aria-hidden="true"
          title={draft.pillarName || 'General'}
          style={{
            position: 'absolute',
            inset: '12px auto 12px 0',
            width: 3.5,
            borderRadius: '0 var(--radius-full) var(--radius-full) 0',
            background: pillarAccent,
          }}
        />

        {/* Top Row: Stage Pill + Scheduled Date Badge */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 9px',
              borderRadius: 'var(--radius-full)',
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.01em',
              background: `color-mix(in srgb, ${stageMeta.accent} 14%, var(--bg-elevated))`,
              border: `1px solid color-mix(in srgb, ${stageMeta.accent} 34%, transparent)`,
              color: 'var(--text-primary)',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: stageMeta.accent,
              }}
            />
            {stageMeta.label}
          </span>

          {formattedDate && (
            <Badge tone="info" size="sm" className="font-mono tabular-nums">
              <Calendar size={10} aria-hidden="true" />
              {formattedDate}
            </Badge>
          )}
        </div>

        {/* Bold Title (accessible primary trigger for Layer 3) */}
        <button
          type="button"
          className="font-display"
          onClick={(e) => {
            e.stopPropagation();
            openDraftDetail(draft);
          }}
          style={{
            border: 0,
            background: 'transparent',
            padding: 0,
            margin: 0,
            textAlign: 'left',
            cursor: 'pointer',
            fontSize: 15.5,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.32,
            color: 'var(--text-primary)',
            textWrap: 'balance',
          }}
        >
          {draft.title}
        </button>

        {/* Bottom Row: Checklist Progress + Quick-Advance Stage Arrow */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginTop: 'auto',
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {totalChecks > 0 ? (
              <span
                className="font-mono tabular-nums"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: allChecksDone ? 'var(--tone-success-text)' : 'var(--text-secondary)',
                }}
              >
                <CheckSquare size={12} aria-hidden="true" />
                {doneCount}/{totalChecks}
              </span>
            ) : (
              <span className="ux-meta-quiet" style={{ fontSize: 11.5 }}>
                No steps
              </span>
            )}
          </div>

          <div
            style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            {prevStage && (
              <button
                type="button"
                onClick={() => void moveStage(draft, -1)}
                aria-label={`Move ${draft.title} back to ${prevStage.label}`}
                title={`Back to ${prevStage.label}`}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid transparent',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  transition: 'background 150ms ease, color 150ms ease',
                }}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
            )}

            {nextStage ? (
              <button
                type="button"
                onClick={() => void moveStage(draft, 1)}
                aria-label={`Advance ${draft.title} to ${nextStage.label}`}
                title={`Advance to ${nextStage.label}`}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 'var(--radius-full)',
                  border: `1px solid color-mix(in srgb, ${nextStage.accent} 38%, var(--border-default))`,
                  background: `color-mix(in srgb, ${nextStage.accent} 12%, var(--bg-elevated))`,
                  color: 'var(--text-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'transform 150ms ease, border-color 150ms ease',
                }}
              >
                <span>{nextStage.shortLabel}</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--tone-success-text)',
                  paddingRight: 2,
                }}
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                Live
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  const activeChecklistDone = activeDraft
    ? activeDraft.checklist.filter((c) => c.done).length
    : 0;
  const activeChecklistTotal = activeDraft ? activeDraft.checklist.length : 0;
  const activeChecklistPct =
    activeChecklistTotal > 0
      ? Math.round((activeChecklistDone / activeChecklistTotal) * 100)
      : 0;

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — PIPELINE PROGRESS STRIP HERO
         ============================================================ */}
      <section className="ux-hero" aria-label="Production pipeline summary">
        <div className="ux-hero__top">
          <span className="ux-kicker">
            <Kanban size={12} aria-hidden="true" />
            <span>
              PRODUCTION MOMENTUM · @{hub.account.handle.replace(/^@/, '')}
            </span>
          </span>

          <div className="ux-hero__actions">
            <LayerTabs<BoardMode>
              value={boardMode}
              onChange={setBoardMode}
              ariaLabel="Pipeline board layout"
              options={[
                {
                  id: 'focused',
                  label: 'Focused 3-Stage',
                  icon: <Columns3 size={14} aria-hidden="true" />,
                },
                {
                  id: 'full',
                  label: 'Full 6-Stage',
                  icon: <LayoutGrid size={14} aria-hidden="true" />,
                },
              ]}
            />
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={14} aria-hidden="true" />}
              onClick={() => openNewDraftModal('idea')}
            >
              New Draft
            </Button>
          </div>
        </div>

        {/* Active Count Numeral + Calm Editorial Summary */}
        <div className="ux-focal-row">
          <div className="ux-focal-group">
            <div className="ux-focal-stat">
              <span className="ux-focal-stat__label">Active in Pipeline</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                <span className="ux-hero-numeral tabular-nums">{activeCount}</span>
                <span className="ux-meta-quiet" style={{ fontSize: 13 }}>
                  {stageCounts.posted} posted · {scheduledCount} scheduled
                </span>
              </div>
            </div>
          </div>

          <p
            className="ux-quote"
            style={{
              maxWidth: 480,
              fontSize: 'clamp(18px, 1.7vw, 20px)',
            }}
          >
            {heroEditorialLine}
          </p>
        </div>

        {/* Sleek 6-Stage Count Pills Strip */}
        <div className="ux-stage-strip" aria-label="Draft counts by stage">
          {STAGES.map((stage) => {
            const count = stageCounts[stage.id];
            return (
              <div
                key={stage.id}
                className="ux-stage-pill"
                style={{ '--stage-accent': stage.accent } as React.CSSProperties}
              >
                <span
                  className="ux-stage-pill__count tabular-nums"
                  style={{
                    color: count > 0 ? 'var(--text-primary)' : 'var(--text-quiet)',
                  }}
                >
                  {count}
                </span>
                <span className="ux-stage-pill__label">{stage.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* ============================================================
          LAYER 2 — FOCUSED 3-STAGE FLOW OR FULL 6-STAGE BOARD
         ============================================================ */}
      <section className="ux-section" aria-label="Drafts board">
        {/* Clean Pillar Filter Bar + Calendar Shortcut */}
        <div className="ux-layer-bar">
          <div className="ux-chip-row" role="group" aria-label="Filter drafts by content pillar">
            <button
              type="button"
              className={`ux-chip ${pillarFilter === 'all' ? 'ux-chip--active' : ''}`}
              onClick={() => setPillarFilter('all')}
            >
              <span>All Pillars</span>
              <span className="font-mono tabular-nums" style={{ opacity: 0.7 }}>
                {drafts.length}
              </span>
            </button>
            {hub.brandDna.contentPillars.map((pillar) => {
              const count = drafts.filter((d) => d.pillarName === pillar.name).length;
              const active = pillarFilter === pillar.name;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  className={`ux-chip ${active ? 'ux-chip--active' : ''}`}
                  onClick={() => setPillarFilter(active ? 'all' : pillar.name)}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: pillar.color,
                      flexShrink: 0,
                    }}
                  />
                  <span>{pillar.name}</span>
                  <span className="font-mono tabular-nums" style={{ opacity: 0.7 }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <Button
            variant="ghost"
            size="xs"
            leftIcon={<Calendar size={13} aria-hidden="true" />}
            onClick={() => onNavigateBranch('calendar-hooks')}
          >
            Open Publishing Calendar
          </Button>
        </div>

        {loading ? (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              color: 'var(--text-muted)',
            }}
          >
            Loading production pipeline…
          </div>
        ) : drafts.length === 0 ? (
          <EmptyState
            icon={<Kanban size={22} aria-hidden="true" />}
            title="No Reels in production yet"
            description="Add a new Reel draft directly here, or promote an approved script from Script Studio with full beat notes attached."
            action={
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus size={14} aria-hidden="true" />}
                  onClick={() => openNewDraftModal('idea')}
                >
                  New Draft
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigateBranch('scripts')}
                >
                  Go to Script Studio
                </Button>
              </div>
            }
          />
        ) : boardMode === 'focused' ? (
          /* DEFAULT: FOCUSED 3-STAGE FLOW (Zero microscopic Kanban columns) */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
              gap: 20,
              alignItems: 'start',
            }}
          >
            {FOCUSED_LANES.map((lane) => {
              const laneDrafts = filteredDrafts
                .filter((d) => lane.stages.includes(d.stage))
                .sort(
                  (a, b) =>
                    lane.stages.indexOf(a.stage) - lane.stages.indexOf(b.stage)
                );

              return (
                <div
                  key={lane.id}
                  style={{
                    background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                    border: '1px solid var(--atmo-hairline, var(--border-default))',
                    borderTop: `2px solid color-mix(in srgb, ${lane.accent} 65%, transparent)`,
                    borderRadius: 'var(--radius-xl)',
                    padding: 18,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    minHeight: 340,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 10,
                      paddingBottom: 12,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div>
                      <div
                        className="font-mono"
                        style={{
                          fontSize: 10,
                          letterSpacing: '0.14em',
                          textTransform: 'uppercase',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {lane.kicker}
                      </div>
                      <h3
                        style={{
                          fontSize: 17,
                          fontWeight: 700,
                          marginTop: 2,
                          letterSpacing: '-0.02em',
                        }}
                      >
                        {lane.title}
                      </h3>
                      <div className="ux-meta-quiet" style={{ marginTop: 2 }}>
                        {lane.subtitle}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
                        {laneDrafts.length}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => openNewDraftModal(lane.defaultNewStage)}
                        aria-label={`Add draft to ${lane.title}`}
                        title={`New draft in ${lane.title}`}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 'var(--radius-full)',
                          border: '1px solid var(--border-default)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {laneDrafts.length === 0 ? (
                    <div
                      style={{
                        padding: '32px 16px',
                        textAlign: 'center',
                        fontSize: 12.5,
                        color: 'var(--text-muted)',
                        border: '1px dashed var(--border-subtle)',
                        borderRadius: 'var(--radius-lg)',
                      }}
                    >
                      Nothing in {lane.title} right now
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {laneDrafts.map((draft) => renderDraftCard(draft))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* 1-CLICK TOGGLE: FULL 6-STAGE KANBAN BOARD */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(6, minmax(252px, 1fr))',
              gap: 14,
              overflowX: 'auto',
              paddingBottom: 12,
              alignItems: 'start',
            }}
          >
            {STAGES.map((stage) => {
              const colDrafts = filteredDrafts.filter((d) => d.stage === stage.id);
              return (
                <div
                  key={stage.id}
                  style={{
                    background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                    border: '1px solid var(--atmo-hairline, var(--border-default))',
                    borderTop: `2px solid color-mix(in srgb, ${stage.accent} 65%, transparent)`,
                    borderRadius: 'var(--radius-lg)',
                    padding: 14,
                    minHeight: 380,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingBottom: 10,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14,
                      }}
                    >
                      {stage.label}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
                        {colDrafts.length}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => openNewDraftModal(stage.id)}
                        aria-label={`Add draft to ${stage.label}`}
                        title={`Add to ${stage.label}`}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 'var(--radius-full)',
                          border: '1px solid var(--border-default)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {colDrafts.length === 0 ? (
                    <div
                      style={{
                        padding: '24px 12px',
                        textAlign: 'center',
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        border: '1px dashed var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                      }}
                    >
                      No drafts in {stage.label}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {colDrafts.map((draft) => renderDraftCard(draft))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ============================================================
          LAYER 3 — PRODUCTION DRAWER (NativeDialog)
         ============================================================ */}
      <NativeDialog
        open={Boolean(activeDraft)}
        onClose={() => setActiveDraft(null)}
        title={activeDraft?.title || 'Production Drawer'}
        subtitle="Checklist, caption & hashtags, audio notes, schedule date, and linked script."
        size="xl"
        footer={
          activeDraft && (
            <div
              style={{
                display: 'flex',
                width: '100%',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 size={14} aria-hidden="true" />}
                onClick={() => void handleDeleteDraft(activeDraft)}
              >
                Delete Draft
              </Button>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="ghost" size="sm" onClick={() => setActiveDraft(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingDetail}
                  leftIcon={<Save size={14} aria-hidden="true" />}
                  onClick={() => void handleSaveDetail()}
                >
                  Save Changes
                </Button>
              </div>
            </div>
          )
        }
      >
        {activeDraft && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Quick Stage Selector Strip */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="ui-label">Production Stage</span>
              <div className="ux-chip-row" role="radiogroup" aria-label="Select production stage">
                {STAGES.map((stage) => {
                  const selected = activeDraft.stage === stage.id;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`ux-chip ${selected ? 'ux-chip--active' : ''}`}
                      style={
                        selected
                          ? {
                              borderColor: stage.accent,
                              background: `color-mix(in srgb, ${stage.accent} 18%, var(--bg-elevated))`,
                            }
                          : undefined
                      }
                      onClick={() => setActiveDraft({ ...activeDraft, stage: stage.id })}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: stage.accent,
                        }}
                      />
                      {stage.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
                gap: 22,
              }}
            >
              {/* Left Column: Core Production Details & Caption Composer */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <label className="ui-field">
                  <span className="ui-label">Draft Title</span>
                  <input
                    className="ui-input"
                    value={activeDraft.title}
                    onChange={(e) => setActiveDraft({ ...activeDraft, title: e.target.value })}
                  />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="ui-field">
                    <span className="ui-label">Content Pillar</span>
                    <select
                      className="ui-select"
                      value={activeDraft.pillarName}
                      onChange={(e) =>
                        setActiveDraft({ ...activeDraft, pillarName: e.target.value })
                      }
                    >
                      <option value="">General</option>
                      {hub.brandDna.contentPillars.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="ui-field">
                    <span className="ui-label">Cover Text / Thumbnail</span>
                    <input
                      className="ui-input"
                      value={coverText}
                      onChange={(e) => setCoverText(e.target.value)}
                      placeholder="3–5 bold words on cover"
                    />
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="ui-field">
                    <span className="ui-label">Schedule Date</span>
                    <input
                      type="date"
                      className="ui-input tabular-nums"
                      value={
                        activeDraft.scheduledDate
                          ? activeDraft.scheduledDate.slice(0, 10)
                          : ''
                      }
                      onChange={(e) =>
                        setActiveDraft({
                          ...activeDraft,
                          scheduledDate: e.target.value || null,
                        })
                      }
                    />
                  </label>
                  <label className="ui-field">
                    <span className="ui-label">Publish Time</span>
                    <input
                      type="time"
                      className="ui-input tabular-nums"
                      value={activeDraft.scheduledTime ?? ''}
                      onChange={(e) =>
                        setActiveDraft({
                          ...activeDraft,
                          scheduledTime: e.target.value || null,
                        })
                      }
                    />
                  </label>
                </div>

                <label className="ui-field">
                  <span className="ui-label">Opening Hook Line</span>
                  <input
                    className="ui-input"
                    value={activeDraft.hookPreview}
                    onChange={(e) =>
                      setActiveDraft({ ...activeDraft, hookPreview: e.target.value })
                    }
                    placeholder="First 3 seconds spoken or on-screen hook..."
                  />
                </label>

                <label className="ui-field">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span className="ui-label">Caption & Hashtag Composer</span>
                    <span className="font-mono tabular-nums ux-meta-quiet" style={{ fontSize: 10.5 }}>
                      {activeDraft.caption.length} chars
                    </span>
                  </div>
                  <textarea
                    className="ui-textarea"
                    rows={5}
                    value={activeDraft.caption}
                    onChange={(e) =>
                      setActiveDraft({ ...activeDraft, caption: e.target.value })
                    }
                    placeholder="Write your publish-ready Instagram caption and hashtags..."
                  />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="ui-field">
                    <span
                      className="ui-label"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <Music size={11} aria-hidden="true" />
                      Audio Track
                    </span>
                    <input
                      className="ui-input"
                      value={activeDraft.audioTrack}
                      onChange={(e) =>
                        setActiveDraft({ ...activeDraft, audioTrack: e.target.value })
                      }
                      placeholder="Track name or VO notes"
                    />
                  </label>
                  <label className="ui-field">
                    <span
                      className="ui-label"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <MapPin size={11} aria-hidden="true" />
                      Filming Location
                    </span>
                    <input
                      className="ui-input"
                      value={activeDraft.filmingLocation}
                      onChange={(e) =>
                        setActiveDraft({
                          ...activeDraft,
                          filmingLocation: e.target.value,
                        })
                      }
                      placeholder="Desk A-Cam, Outdoor, Studio..."
                    />
                  </label>
                </div>

                <label className="ui-field">
                  <span className="ui-label">Posted Instagram Permalink</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="url"
                      className="ui-input"
                      value={postedPermalink}
                      onChange={(e) => setPostedPermalink(e.target.value)}
                      placeholder="https://instagram.com/reel/..."
                    />
                    {postedPermalink && (
                      <a
                        href={postedPermalink}
                        target="_blank"
                        rel="noreferrer"
                        className="ui-btn ui-btn--outline ui-btn--sm"
                        aria-label="Open posted permalink"
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </label>
              </div>

              {/* Right Column: Interactive Checklist + Linked Script + Notes */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Filming & Editing Checklist */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-default)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="ui-label">Filming & Editing Checklist</span>
                    <Badge
                      tone={
                        activeChecklistTotal > 0 &&
                        activeChecklistDone === activeChecklistTotal
                          ? 'success'
                          : 'info'
                      }
                      size="sm"
                      className="font-mono tabular-nums"
                    >
                      {activeChecklistDone}/{activeChecklistTotal} done
                    </Badge>
                  </div>

                  {/* Subtle progress track */}
                  <div
                    style={{
                      height: 5,
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--bg-elevated)',
                      overflow: 'hidden',
                    }}
                    role="progressbar"
                    aria-valuenow={activeChecklistPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Production checklist completion"
                  >
                    <div
                      style={{
                        width: `${activeChecklistPct}%`,
                        height: '100%',
                        background:
                          activeChecklistPct === 100
                            ? 'var(--accent-emerald)'
                            : 'var(--gradient-ig)',
                        transition: 'width 200ms ease',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeDraft.checklist.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 9,
                            cursor: 'pointer',
                            flex: 1,
                            fontSize: 13,
                            textDecoration: item.done ? 'line-through' : 'none',
                            color: item.done
                              ? 'var(--text-muted)'
                              : 'var(--text-primary)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={() => toggleChecklist(item.id)}
                          />
                          {item.label}
                        </label>
                        <button
                          type="button"
                          onClick={() => removeChecklistItem(item.id)}
                          aria-label={`Remove ${item.label}`}
                          style={{
                            border: 0,
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '2px 6px',
                            fontSize: 15,
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="ui-input"
                      style={{ padding: '7px 10px', fontSize: 12.5 }}
                      value={newCheckLabel}
                      onChange={(e) => setNewCheckLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addChecklistItem();
                        }
                      }}
                      placeholder="Add production step..."
                    />
                    <Button variant="secondary" size="sm" onClick={addChecklistItem}>
                      Add
                    </Button>
                  </div>
                </div>

                {/* Linked Script Preview */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-default)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      className="ui-label"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <FileText size={12} aria-hidden="true" />
                      Linked Script
                    </span>
                    {linkedScript && (
                      <Button
                        variant="outline"
                        size="xs"
                        rightIcon={<ChevronRight size={12} aria-hidden="true" />}
                        onClick={() => {
                          setActiveDraft(null);
                          onNavigateBranch('scripts', linkedScript.id);
                        }}
                      >
                        Open in Studio
                      </Button>
                    )}
                  </div>

                  {linkedScript ? (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div className="ux-quote" style={{ fontSize: 16.5 }}>
                        “{linkedScript.hook0to3s}”
                      </div>
                      <p style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {linkedScript.retentionBody.slice(0, 220)}
                        {linkedScript.retentionBody.length > 220 ? '…' : ''}
                      </p>
                      {linkedScript.visualBrollNotes && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          <strong style={{ color: 'var(--text-secondary)' }}>B-Roll:</strong>{' '}
                          {linkedScript.visualBrollNotes.slice(0, 140)}
                        </div>
                      )}
                      {linkedScript.cta && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          <strong style={{ color: 'var(--text-secondary)' }}>CTA:</strong>{' '}
                          {linkedScript.cta}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="ux-meta-quiet">
                      No script linked yet. Promote a script from Script Studio to carry over
                      full beat notes automatically.
                    </p>
                  )}
                </div>

                <label className="ui-field">
                  <span className="ui-label">Production Notes</span>
                  <textarea
                    className="ui-textarea"
                    rows={3}
                    value={plainNotes}
                    onChange={(e) => setPlainNotes(e.target.value)}
                    placeholder="Editing reminders, collaborator tags, brand deliverables..."
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — NEW DRAFT MODAL (NativeDialog)
         ============================================================ */}
      <NativeDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Production Draft"
        subtitle="Add a Reel card to your pipeline with a default filming checklist."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={creating}
              onClick={() => void handleCreateDraft()}
            >
              Create Draft
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleCreateDraft}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Reel Title *</span>
            <input
              className="ui-input"
              required
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Desk Mic Audio Comparison Reel"
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Starting Stage</span>
              <select
                className="ui-select"
                value={newStage}
                onChange={(e) => setNewStage(e.target.value as DraftStage)}
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={newPillar}
                onChange={(e) => setNewPillar(e.target.value)}
              >
                <option value="">General</option>
                {hub.brandDna.contentPillars.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="ui-field">
            <span className="ui-label">Target Publish Date (optional)</span>
            <input
              type="date"
              className="ui-input tabular-nums"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </label>
        </form>
      </NativeDialog>
    </div>
  );
}
