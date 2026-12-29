import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Flame,
  Plus,
  Radar,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { Competitor, CompetitorReel, IngestCompetitorRequest } from '@shared/types';
import { api } from '@client/lib/api';
import {
  formatCompactNumber,
  formatDataSourceLabel,
  formatPercent,
  formatShortDate,
} from '@client/lib/format';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LayerTabs,
  NativeDialog,
} from '@client/components/ui/Primitives';

type CompTab = 'outliers' | 'rivals';

interface FlattenedOutlier {
  competitor: Competitor;
  reel: CompetitorReel;
}

function estimatePostsPerWeek(reels: CompetitorReel[]): number {
  if (reels.length === 0) return 0;
  if (reels.length === 1) return 1.5;
  const times = reels
    .map((r) => new Date(r.postedAt).getTime())
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  if (times.length < 2) return reels.length;
  const spanDays = Math.max(7, (times[times.length - 1] - times[0]) / (1000 * 60 * 60 * 24));
  return Number(((reels.length / spanDays) * 7).toFixed(1));
}

function normalizeOptionalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function CompetitorsView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CompTab>('outliers');
  const [showAllReels, setShowAllReels] = useState(false);
  const [rivalFilterId, setRivalFilterId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Layer 3: Track Rival Modal
  const [trackOpen, setTrackOpen] = useState(false);
  const [handleInput, setHandleInput] = useState('');
  const [ingestMode, setIngestMode] = useState<IngestCompetitorRequest['mode']>('auto');
  const [showManualFields, setShowManualFields] = useState(false);
  const [manualDisplayName, setManualDisplayName] = useState('');
  const [manualFollowers, setManualFollowers] = useState('');
  const [manualAvgViews, setManualAvgViews] = useState('');
  const [manualEngRate, setManualEngRate] = useState('');
  const [manualOverlap, setManualOverlap] = useState('');
  const [ingesting, setIngesting] = useState(false);

  // Layer 3: Inspect Outlier + Breakdown Notes Modal
  const [inspectEntry, setInspectEntry] = useState<FlattenedOutlier | null>(null);
  const [breakdownNotes, setBreakdownNotes] = useState<Record<string, string>>({});
  const [stealingId, setStealingId] = useState<string | null>(null);

  // Layer 3: Log Rival Reel Modal
  const [addReelOpen, setAddReelOpen] = useState(false);
  const [reelCompetitorId, setReelCompetitorId] = useState('');
  const [reelHook, setReelHook] = useState('');
  const [reelCaption, setReelCaption] = useState('');
  const [reelFormat, setReelFormat] = useState('Talking Head + B-Roll');
  const [reelPermalink, setReelPermalink] = useState('');
  const [reelViews, setReelViews] = useState('120000');
  const [reelLikes, setReelLikes] = useState('8400');
  const [reelComments, setReelComments] = useState('210');
  const [reelShares, setReelShares] = useState('1450');
  const [reelOutlier, setReelOutlier] = useState('2.8');
  const [savingReel, setSavingReel] = useState(false);

  const tableCaptionId = useId();
  const trackFormId = useId();
  const logReelFormId = useId();

  async function loadCompetitors() {
    setLoading(true);
    try {
      const data = await api.listCompetitors(accountId);
      setCompetitors(data);
      setReelCompetitorId((prev) => {
        if (prev && data.some((c) => c.id === prev)) return prev;
        return data[0]?.id ?? '';
      });
    } catch (err) {
      onShowToast(
        'Could not load competitors',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setRivalFilterId(null);
    setConfirmDeleteId(null);
    setInspectEntry(null);
    void loadCompetitors();
  }, [accountId]);

  const allReelsSorted = useMemo<FlattenedOutlier[]>(() => {
    const rows: FlattenedOutlier[] = [];
    for (const comp of competitors) {
      for (const reel of comp.reels ?? []) {
        rows.push({ competitor: comp, reel });
      }
    }
    return rows.sort(
      (a, b) => b.reel.outlierScore - a.reel.outlierScore || b.reel.views - a.reel.views
    );
  }, [competitors]);

  // Honor deep-linked selectedItemId (either a competitor reel or competitor profile)
  useEffect(() => {
    if (!selectedItemId || competitors.length === 0) return;
    const matchedReel = allReelsSorted.find((entry) => entry.reel.id === selectedItemId);
    if (matchedReel) {
      setActiveTab('outliers');
      setInspectEntry(matchedReel);
      return;
    }
    const matchedComp = competitors.find((comp) => comp.id === selectedItemId);
    if (matchedComp) {
      setActiveTab('rivals');
    }
  }, [selectedItemId, competitors, allReelsSorted]);

  const outlierReels = useMemo(
    () => allReelsSorted.filter((entry) => entry.reel.outlierScore >= 2),
    [allReelsSorted]
  );

  const topOutlier = outlierReels[0] ?? allReelsSorted[0] ?? null;

  const avgRivalViews = useMemo(() => {
    if (competitors.length === 0) return 0;
    const total = competitors.reduce((sum, c) => sum + (Number(c.avgViews) || 0), 0);
    return Math.round(total / competitors.length);
  }, [competitors]);

  const filteredRival = useMemo(
    () => (rivalFilterId ? competitors.find((c) => c.id === rivalFilterId) ?? null : null),
    [competitors, rivalFilterId]
  );

  const visibleFeed = useMemo(() => {
    const base = showAllReels ? allReelsSorted : outlierReels;
    if (rivalFilterId) {
      return base.filter((entry) => entry.competitor.id === rivalFilterId);
    }
    if (topOutlier) {
      return base.filter((entry) => entry.reel.id !== topOutlier.reel.id);
    }
    return base;
  }, [allReelsSorted, outlierReels, showAllReels, rivalFilterId, topOutlier]);

  const selectedReelCompetitor = useMemo(
    () => competitors.find((c) => c.id === reelCompetitorId) ?? null,
    [competitors, reelCompetitorId]
  );

  const estimatedMultiplier = useMemo(() => {
    const views = Number(reelViews);
    const baseline = selectedReelCompetitor?.avgViews ?? 0;
    if (!Number.isFinite(views) || views <= 0 || baseline <= 0) return null;
    return Number((views / baseline).toFixed(1));
  }, [reelViews, selectedReelCompetitor]);

  async function handleTrackCompetitor(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = handleInput.trim().replace(/^@/, '');
    if (!cleaned) {
      onShowToast('Enter a competitor @handle', 'warning');
      return;
    }
    setIngesting(true);
    try {
      const payload: IngestCompetitorRequest = {
        handle: cleaned,
        mode: ingestMode,
        displayName: manualDisplayName.trim() || undefined,
        followersCount: manualFollowers ? Number(manualFollowers) : undefined,
        avgViews: manualAvgViews ? Number(manualAvgViews) : undefined,
        engagementRate: manualEngRate ? Number(manualEngRate) : undefined,
        nicheOverlap: manualOverlap.trim() || undefined,
      };
      const res = await api.ingestCompetitor(accountId, payload);
      setTrackOpen(false);
      setHandleInput('');
      setIngestMode('auto');
      setShowManualFields(false);
      setManualDisplayName('');
      setManualFollowers('');
      setManualAvgViews('');
      setManualEngRate('');
      setManualOverlap('');
      await loadCompetitors();
      await onRefreshHub();
      onShowToast(
        `Tracking @${res.competitor.handle}`,
        res.warnings?.length ? 'warning' : 'success',
        res.warnings?.[0] ??
          `Loaded via ${formatDataSourceLabel(res.sourceUsed)} (${res.reelsImported} reels).`
      );
    } catch (err) {
      onShowToast(
        'Failed to track competitor',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setIngesting(false);
    }
  }

  async function handleDeleteCompetitor(comp: Competitor) {
    setDeletingId(comp.id);
    try {
      await api.deleteCompetitor(comp.id);
      setCompetitors((prev) => prev.filter((c) => c.id !== comp.id));
      if (rivalFilterId === comp.id) setRivalFilterId(null);
      if (inspectEntry?.competitor.id === comp.id) setInspectEntry(null);
      setConfirmDeleteId(null);
      await onRefreshHub();
      onShowToast(`Removed @${comp.handle}`, 'info');
    } catch (err) {
      onShowToast(
        'Could not delete competitor',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setDeletingId(null);
    }
  }

  function openAddReelFor(compId?: string) {
    if (compId) setReelCompetitorId(compId);
    else if (competitors[0]) setReelCompetitorId(competitors[0].id);
    setReelHook('');
    setReelCaption('');
    setReelFormat('Talking Head + B-Roll');
    setReelPermalink('');
    setReelViews('120000');
    setReelLikes('8400');
    setReelComments('210');
    setReelShares('1450');
    setReelOutlier('2.8');
    setAddReelOpen(true);
  }

  async function handleSaveCompetitorReel(e: React.FormEvent) {
    e.preventDefault();
    if (!reelCompetitorId || !reelHook.trim()) {
      onShowToast('Select a competitor and enter the opening hook', 'warning');
      return;
    }
    setSavingReel(true);
    try {
      await api.addCompetitorReel(reelCompetitorId, {
        hookText: reelHook.trim(),
        caption: reelCaption.trim() || reelHook.trim(),
        formatTag: reelFormat.trim() || 'Reel',
        permalink: normalizeOptionalUrl(reelPermalink),
        views: Math.max(0, Number(reelViews) || 0),
        likes: Math.max(0, Number(reelLikes) || 0),
        comments: Math.max(0, Number(reelComments) || 0),
        shares: Math.max(0, Number(reelShares) || 0),
        outlierScore: Math.max(0.1, Number(reelOutlier) || 2.0),
        postedAt: new Date().toISOString(),
      });
      setAddReelOpen(false);
      await loadCompetitors();
      await onRefreshHub();
      onShowToast('Competitor reel logged', 'success');
    } catch (err) {
      onShowToast(
        'Could not add competitor reel',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingReel(false);
    }
  }

  async function handleStealStructure(item: FlattenedOutlier) {
    setStealingId(item.reel.id);
    try {
      const note = breakdownNotes[item.reel.id]?.trim();
      const defaultPillar = hub.brandDna.contentPillars[0]?.name ?? 'Growth';
      const created = await api.createIdea(accountId, {
        title: `Remix: ${item.reel.hookText.slice(0, 64)}`,
        hook: item.reel.hookText,
        angle: `Adapted from @${item.competitor.handle}'s ${item.reel.outlierScore.toFixed(1)}x outlier (${item.reel.formatTag}) for ${hub.brandDna.niche || 'our niche'}.`,
        pillarName: defaultPillar,
        format: item.reel.formatTag || 'Talking Head + B-Roll',
        priority: 'high',
        effort: 'medium',
        potentialScore: Math.min(98, Math.max(76, Math.round(70 + item.reel.outlierScore * 7))),
        status: 'shortlisted',
        sourceCompetitorReelId: item.reel.id,
        notes: note
          ? `Hook Breakdown:\n${note}\n\nOriginal caption: ${item.reel.caption}`
          : `Source @${item.competitor.handle} (${formatCompactNumber(item.reel.views)} views): ${item.reel.caption}`,
      });
      setInspectEntry(null);
      await onRefreshHub();
      onShowToast(
        'Structure stolen into Reel Ideas',
        'success',
        `Created "${created.title}" — opening Ideas board.`
      );
      onNavigateBranch('ideas', created.id);
    } catch (err) {
      onShowToast(
        'Could not create Reel Idea',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setStealingId(null);
    }
  }

  function handleInspectRivalOutliers(comp: Competitor) {
    setRivalFilterId(comp.id);
    const hasOutliers = (comp.reels ?? []).some((r) => r.outlierScore >= 2);
    setShowAllReels(!hasOutliers);
    setActiveTab('outliers');
  }

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — #1 COMPETITOR VIRAL OUTLIER SPOTLIGHT
         ============================================================ */}
      <section className="ux-hero" aria-label="Top Competitor Outlier Spotlight">
        <div className="ux-hero__top">
          <span className="ux-kicker">
            <Flame size={12} aria-hidden="true" />
            <span>
              {loading && competitors.length === 0
                ? 'COMPETITOR RADAR · LOADING BENCHMARKS'
                : topOutlier
                  ? `${topOutlier.reel.outlierScore >= 2 ? '#1 VIRAL OUTLIER TO STUDY' : 'TOP RIVAL REEL TO STUDY'} · @${topOutlier.competitor.handle}`
                  : `COMPETITOR RADAR · ${competitors.length} RIVALS TRACKED`}
            </span>
          </span>
          <div className="ux-hero__actions">
            <Button
              variant={topOutlier ? 'secondary' : 'primary'}
              size="sm"
              leftIcon={<UserPlus size={14} aria-hidden="true" />}
              onClick={() => setTrackOpen(true)}
            >
              Track Rival
            </Button>
          </div>
        </div>

        {loading && competitors.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBlock: 10 }}>
            <div
              style={{
                height: 28,
                width: '72%',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
              }}
            />
            <div
              style={{
                height: 16,
                width: '44%',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
              }}
            />
          </div>
        ) : topOutlier ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 28,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: '1 1 460px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p className="ux-quote ux-quote--lg">“{topOutlier.reel.hookText}”</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span
                    className="font-display"
                    style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}
                  >
                    @{topOutlier.competitor.handle}
                  </span>
                  <Badge tone="neutral" size="sm">
                    {topOutlier.reel.formatTag || 'Reel'}
                  </Badge>
                  <span
                    className="font-mono tabular-nums ux-meta-quiet"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {formatCompactNumber(topOutlier.reel.views)} views ·{' '}
                    {formatCompactNumber(topOutlier.reel.likes)} likes ·{' '}
                    {formatCompactNumber(topOutlier.reel.shares)} shares
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: 6,
                  flexShrink: 0,
                }}
              >
                <span
                  className="ux-hero-numeral"
                  style={{
                    color:
                      topOutlier.reel.outlierScore >= 2
                        ? 'var(--branch-accent-ink, var(--accent-violet))'
                        : 'var(--text-primary)',
                  }}
                >
                  {topOutlier.reel.outlierScore.toFixed(1)}x
                </span>
                <span className="ux-kicker ux-kicker--muted">ABOVE RIVAL AVERAGE</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Button
                variant="primary"
                size="md"
                loading={stealingId === topOutlier.reel.id}
                leftIcon={<Sparkles size={14} aria-hidden="true" />}
                rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                onClick={() => handleStealStructure(topOutlier)}
              >
                Steal Structure to Idea
              </Button>
              <Button variant="outline" size="md" onClick={() => setInspectEntry(topOutlier)}>
                Breakdown & Notes
              </Button>
              {topOutlier.reel.permalink && (
                <a
                  href={topOutlier.reel.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn ui-btn--ghost ui-btn--md"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Watch Reel
                </a>
              )}
            </div>
          </>
        ) : competitors.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
            <h2 className="ux-headline">
              Log a standout rival Reel to dissect its{' '}
              <span className="ux-serif-accent">winning hook</span>.
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              You’re tracking {competitors.length}{' '}
              {competitors.length === 1 ? 'rival' : 'rivals'}, but no breakout Reels are logged
              yet. Add a high-performing Reel to surface its multiplier and remix structure.
            </p>
            <div>
              <Button
                variant="primary"
                size="md"
                leftIcon={<Plus size={14} aria-hidden="true" />}
                onClick={() => openAddReelFor()}
              >
                Log Rival Reel
              </Button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 640 }}>
            <h2 className="ux-headline">
              Spot 2x+ breakout hooks across <span className="ux-serif-accent">your niche</span>.
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              Add 3–5 niche peers via Meta Business Discovery, Agent-Reach, or manual benchmarks to
              surface their highest-performing Reels and adapt the winning structure in one click.
            </p>
          </div>
        )}

        {/* Recessed Quiet Summary Ribbon */}
        {!loading && competitors.length > 0 && (
          <div className="ux-sub-ribbon" aria-label="Competitor Radar Summary">
            <div className="ux-sub-ribbon__item">
              <span className="ux-sub-ribbon__label">Tracked Rivals</span>
              <span className="ux-sub-ribbon__value">{competitors.length}</span>
              <span className="ux-sub-ribbon__hint">
                {allReelsSorted.length} {allReelsSorted.length === 1 ? 'reel' : 'reels'} analyzed
              </span>
            </div>
            <div className="ux-sub-ribbon__item">
              <span className="ux-sub-ribbon__label">2x+ Viral Outliers</span>
              <span
                className="ux-sub-ribbon__value"
                style={{
                  color:
                    outlierReels.length > 0
                      ? 'var(--atmo-signal-gold-ink, var(--accent-amber))'
                      : 'var(--text-primary)',
                }}
              >
                {outlierReels.length}
              </span>
              <span className="ux-sub-ribbon__hint">High-leverage hooks ready to remix</span>
            </div>
            <div className="ux-sub-ribbon__item">
              <span className="ux-sub-ribbon__label">Rival Avg Views</span>
              <span className="ux-sub-ribbon__value">{formatCompactNumber(avgRivalViews)}</span>
              <span className="ux-sub-ribbon__hint">
                vs your {formatCompactNumber(hub.stats.avgViews)} avg
              </span>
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
          onChange={(next) => {
            setActiveTab(next);
            if (next === 'rivals') setRivalFilterId(null);
          }}
          ariaLabel="Competitors workspace views"
          options={[
            { id: 'outliers', label: 'Viral Outliers Feed', count: outlierReels.length },
            { id: 'rivals', label: 'Tracked Rivals', count: competitors.length },
          ]}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {activeTab === 'outliers' && filteredRival && (
            <button
              type="button"
              className="ux-chip ux-chip--active"
              onClick={() => setRivalFilterId(null)}
              aria-label={`Clear filter for @${filteredRival.handle}`}
            >
              <span>@{filteredRival.handle}</span>
              <X size={12} aria-hidden="true" />
            </button>
          )}

          {activeTab === 'outliers' && allReelsSorted.length > outlierReels.length && (
            <button
              type="button"
              className={`ux-chip ${showAllReels ? 'ux-chip--active' : ''}`}
              onClick={() => setShowAllReels((v) => !v)}
            >
              {showAllReels
                ? `All Logged Reels (${allReelsSorted.length})`
                : `≥2x Outliers Only (${outlierReels.length})`}
            </button>
          )}

          {competitors.length > 0 && (
            <Button
              variant="outline"
              size="xs"
              style={{ borderRadius: 'var(--radius-full)', height: 30 }}
              leftIcon={<Plus size={12} aria-hidden="true" />}
              onClick={() => openAddReelFor(filteredRival?.id)}
            >
              Log Reel
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="ux-grid-2" aria-busy="true" aria-label="Loading competitor data">
          {[0, 1].map((idx) => (
            <div key={idx} className="ux-card" style={{ minHeight: 196, opacity: 0.6 }}>
              <div
                style={{
                  height: 16,
                  width: '40%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
              <div
                style={{
                  height: 52,
                  width: '92%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
              <div
                style={{
                  marginTop: 'auto',
                  height: 28,
                  width: '55%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
            </div>
          ))}
        </div>
      ) : activeTab === 'outliers' ? (
        visibleFeed.length === 0 ? (
          <EmptyState
            icon={<Flame size={22} aria-hidden="true" />}
            title={
              filteredRival
                ? `No matching reels for @${filteredRival.handle}`
                : !rivalFilterId && topOutlier && !showAllReels && outlierReels.length === 1
                  ? 'Top outlier spotlighted above'
                  : allReelsSorted.length > 0 && !showAllReels
                    ? 'No 2x+ viral outliers yet'
                    : 'No viral competitor outliers logged yet'
            }
            description={
              filteredRival
                ? `Clear the rival filter or log a new Reel for @${filteredRival.handle}.`
                : !rivalFilterId && topOutlier && !showAllReels && outlierReels.length === 1
                  ? 'Your sole 2x+ breakout Reel is featured in the spotlight hero above. Log another rival Reel or show all logged Reels to compare more hooks.'
                  : allReelsSorted.length > 0 && !showAllReels
                    ? `${allReelsSorted.length} rival reels are logged below the 2x threshold. View all logged reels or add a breakout outlier.`
                    : 'Track a rival or log a standout 2x+ Reel to dissect its hook and steal its structure.'
            }
            action={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {filteredRival && (
                  <Button variant="secondary" size="sm" onClick={() => setRivalFilterId(null)}>
                    Show All Rivals
                  </Button>
                )}
                {!showAllReels && allReelsSorted.length > outlierReels.length && (
                  <Button variant="secondary" size="sm" onClick={() => setShowAllReels(true)}>
                    Show All ({allReelsSorted.length})
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    competitors.length > 0 ? openAddReelFor(filteredRival?.id) : setTrackOpen(true)
                  }
                >
                  {competitors.length > 0 ? 'Log Rival Reel' : 'Track First Rival'}
                </Button>
              </div>
            }
          />
        ) : (
          <div className="ux-grid-2">
            {visibleFeed.map((entry) => {
              const { competitor, reel } = entry;
              const isSpotlight = topOutlier?.reel.id === reel.id;
              const hasNotes = Boolean(breakdownNotes[reel.id]?.trim());

              return (
                <article
                  key={reel.id}
                  tabIndex={0}
                  aria-label={`@${competitor.handle} ${reel.outlierScore.toFixed(1)}x outlier: ${reel.hookText}`}
                  className={`ux-card ux-card--interactive ${isSpotlight ? 'ux-card--accent' : ''}`}
                  onClick={() => setInspectEntry(entry)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setInspectEntry(entry);
                    }
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong className="font-display" style={{ fontSize: 14.5 }}>
                        @{competitor.handle}
                      </strong>
                      <Badge tone="neutral" size="sm">
                        {reel.formatTag || 'Reel'}
                      </Badge>
                    </div>
                    <Badge
                      tone={reel.outlierScore >= 2 ? 'viral' : 'neutral'}
                      size="md"
                      className="font-mono tabular-nums"
                    >
                      <Flame size={11} aria-hidden="true" />
                      {reel.outlierScore.toFixed(1)}x
                    </Badge>
                  </div>

                  <p
                    className="ux-quote--card"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    “{reel.hookText}”
                  </p>

                  <div
                    className="font-mono tabular-nums ux-meta-quiet"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px 14px',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>{formatCompactNumber(reel.views)} views</span>
                    <span>{formatCompactNumber(reel.likes)} likes</span>
                    <span>{formatCompactNumber(reel.shares)} shares</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {formatShortDate(reel.postedAt)}
                    </span>
                  </div>

                  <div className="ux-card__footer" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={stealingId === reel.id}
                      leftIcon={<Sparkles size={13} aria-hidden="true" />}
                      rightIcon={<ArrowRight size={13} aria-hidden="true" />}
                      onClick={() => handleStealStructure(entry)}
                    >
                      Steal Structure
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setInspectEntry(entry)}>
                      {hasNotes ? 'Notes •' : 'Breakdown'}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : competitors.length === 0 ? (
        <EmptyState
          icon={<Radar size={22} aria-hidden="true" />}
          title="No rivals tracked yet"
          description="Track niche creators to benchmark average views, posting frequency, and viral outliers."
          action={
            <Button variant="primary" size="sm" onClick={() => setTrackOpen(true)}>
              Track First Rival
            </Button>
          }
        />
      ) : (
        <div className="ux-section">
          <div className="ux-grid-3">
            {competitors.map((comp) => {
              const reelsCount = comp.reels?.length ?? 0;
              const postsPerWk = estimatePostsPerWeek(comp.reels ?? []);
              const outCount = (comp.reels ?? []).filter((r) => r.outlierScore >= 2).length;
              const confirming = confirmDeleteId === comp.id;

              return (
                <article key={comp.id} className="ux-card">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3
                          className="font-display"
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          @{comp.handle}
                        </h3>
                        <Badge tone="neutral" size="sm">
                          {formatDataSourceLabel(comp.dataSource)}
                        </Badge>
                      </div>
                      <div className="ux-meta-quiet" style={{ marginTop: 4 }}>
                        {comp.displayName}
                        {comp.nicheOverlap ? ` · ${comp.nicheOverlap}` : ''}
                      </div>
                    </div>

                    {confirming ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <Button
                          variant="danger"
                          size="xs"
                          loading={deletingId === comp.id}
                          onClick={() => handleDeleteCompetitor(comp)}
                        >
                          Remove
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label={`Remove @${comp.handle}`}
                        onClick={() => setConfirmDeleteId(comp.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    )}
                  </div>

                  {/* Oversized Avg Views & Followers Numerals */}
                  <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', paddingTop: 2 }}>
                    <div className="ux-focal-stat">
                      <span className="ux-focal-stat__label">Avg Views</span>
                      <span
                        className="ux-sub-numeral"
                        style={{ color: 'var(--branch-accent-ink, var(--accent-violet))' }}
                      >
                        {formatCompactNumber(comp.avgViews)}
                      </span>
                    </div>
                    <div className="ux-focal-stat">
                      <span className="ux-focal-stat__label">Followers</span>
                      <span className="ux-sub-numeral" style={{ color: 'var(--text-primary)' }}>
                        {formatCompactNumber(comp.followersCount)}
                      </span>
                    </div>
                  </div>

                  {/* Quiet Secondary Metadata */}
                  <div
                    className="ux-meta-quiet font-mono tabular-nums"
                    style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
                  >
                    <span>{formatPercent(comp.engagementRate)} eng</span>
                    <span aria-hidden="true">·</span>
                    <span>{postsPerWk} posts/wk</span>
                    {outCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleInspectRivalOutliers(comp)}
                        style={{
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                        }}
                        title={`View ${outCount} viral outliers from @${comp.handle}`}
                      >
                        <Badge tone="viral" size="sm">
                          <Flame size={10} aria-hidden="true" />
                          {outCount} {outCount === 1 ? 'outlier' : 'outliers'}
                        </Badge>
                      </button>
                    )}
                  </div>

                  <div className="ux-card__footer">
                    <span className="ux-meta-quiet font-mono tabular-nums">
                      {reelsCount} {reelsCount === 1 ? 'reel' : 'reels'} logged
                    </span>
                    <Button
                      variant="outline"
                      size="xs"
                      leftIcon={<Plus size={12} aria-hidden="true" />}
                      onClick={() => openAddReelFor(comp.id)}
                    >
                      Log Reel
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Clean Benchmark Comparison Strip */}
          <Card
            title="You vs Tracked Rivals"
            subtitle="Direct reach and engagement comparison against your account baseline"
            padding="none"
          >
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tableCaptionId}
              className="table-wrapper"
              style={{ border: 0, borderRadius: 0, boxShadow: 'none' }}
            >
              <table className="data-table">
                <caption id={tableCaptionId}>
                  Benchmark across @{hub.account.handle} and {competitors.length} rivals
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Followers</th>
                    <th scope="col">Avg Views</th>
                    <th scope="col">Eng %</th>
                    <th scope="col">Posts / Wk</th>
                    <th scope="col">Outliers</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>@{hub.account.handle}</strong>
                        <Badge tone="brand" size="sm">
                          You
                        </Badge>
                      </div>
                    </th>
                    <td
                      className="font-mono tabular-nums"
                      style={{ fontWeight: 600, color: 'var(--text-primary)' }}
                    >
                      {formatCompactNumber(hub.account.followersCount)}
                    </td>
                    <td
                      className="font-mono tabular-nums"
                      style={{ fontWeight: 600, color: 'var(--text-primary)' }}
                    >
                      {formatCompactNumber(hub.stats.avgViews)}
                    </td>
                    <td
                      className="font-mono tabular-nums"
                      style={{ fontWeight: 600, color: 'var(--text-primary)' }}
                    >
                      {formatPercent(hub.stats.avgEngagementRate)}
                    </td>
                    <td className="font-mono tabular-nums">
                      {hub.brandDna.postingCadenceTarget} target
                    </td>
                    <td className="font-mono tabular-nums">{hub.stats.outlierCount}</td>
                  </tr>
                  {competitors.map((comp) => (
                    <tr key={comp.id}>
                      <th scope="row">@{comp.handle}</th>
                      <td className="font-mono tabular-nums">
                        {formatCompactNumber(comp.followersCount)}
                      </td>
                      <td className="font-mono tabular-nums">
                        {formatCompactNumber(comp.avgViews)}
                      </td>
                      <td className="font-mono tabular-nums">
                        {formatPercent(comp.engagementRate)}
                      </td>
                      <td className="font-mono tabular-nums">
                        {estimatePostsPerWeek(comp.reels ?? [])}
                      </td>
                      <td className="font-mono tabular-nums">
                        {(comp.reels ?? []).filter((r) => r.outlierScore >= 2).length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ============================================================
          LAYER 3 — TRACK COMPETITOR MODAL
         ============================================================ */}
      <NativeDialog
        open={trackOpen}
        onClose={() => setTrackOpen(false)}
        title="Track Niche Rival"
        subtitle="Pull profile benchmarks & viral Reels via Meta Business Discovery, Agent-Reach, or manual entry."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setTrackOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={trackFormId}
              variant="primary"
              size="sm"
              loading={ingesting}
              leftIcon={<UserPlus size={14} aria-hidden="true" />}
            >
              Track Rival
            </Button>
          </>
        }
      >
        <form
          id={trackFormId}
          onSubmit={handleTrackCompetitor}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Instagram Handle *</span>
            <input
              className="ui-input"
              required
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="@competitorhandle"
              autoFocus
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Ingestion Source</span>
            <select
              className="ui-select"
              value={ingestMode}
              onChange={(e) => {
                const m = e.target.value as IngestCompetitorRequest['mode'];
                setIngestMode(m);
                if (m === 'manual') setShowManualFields(true);
              }}
            >
              <option value="auto">Auto (Meta / Agent-Reach)</option>
              <option value="meta_api">Meta Business Discovery</option>
              <option value="agent_reach">Agent-Reach Channel</option>
              <option value="manual">Manual Entry</option>
            </select>
          </label>

          <div>
            <Button variant="ghost" size="xs" onClick={() => setShowManualFields((v) => !v)}>
              {showManualFields
                ? 'Hide optional manual metrics'
                : '+ Enter manual metrics (optional)'}
            </Button>
          </div>

          {showManualFields && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="ui-field">
                <span className="ui-label">Display Name</span>
                <input
                  className="ui-input"
                  value={manualDisplayName}
                  onChange={(e) => setManualDisplayName(e.target.value)}
                  placeholder="Creator name"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Niche Overlap</span>
                <input
                  className="ui-input"
                  value={manualOverlap}
                  onChange={(e) => setManualOverlap(e.target.value)}
                  placeholder="e.g., Short-form storytelling"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Followers</span>
                <input
                  className="ui-input tabular-nums"
                  type="number"
                  min={0}
                  value={manualFollowers}
                  onChange={(e) => setManualFollowers(e.target.value)}
                  placeholder="45000"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Avg Views</span>
                <input
                  className="ui-input tabular-nums"
                  type="number"
                  min={0}
                  value={manualAvgViews}
                  onChange={(e) => setManualAvgViews(e.target.value)}
                  placeholder="32000"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Eng. Rate %</span>
                <input
                  className="ui-input tabular-nums"
                  type="number"
                  min={0}
                  step={0.1}
                  value={manualEngRate}
                  onChange={(e) => setManualEngRate(e.target.value)}
                  placeholder="4.2"
                />
              </label>
            </div>
          )}
        </form>
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — LOG COMPETITOR REEL MODAL
         ============================================================ */}
      <NativeDialog
        open={addReelOpen}
        onClose={() => setAddReelOpen(false)}
        title="Log Competitor Reel"
        subtitle="Record a standout Reel from a tracked rival to dissect its hook and remix structure."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAddReelOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={logReelFormId}
              variant="primary"
              size="sm"
              loading={savingReel}
            >
              Save Rival Reel
            </Button>
          </>
        }
      >
        <form
          id={logReelFormId}
          onSubmit={handleSaveCompetitorReel}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Competitor *</span>
            <select
              className="ui-select"
              value={reelCompetitorId}
              onChange={(e) => setReelCompetitorId(e.target.value)}
            >
              {competitors.map((c) => (
                <option key={c.id} value={c.id}>
                  @{c.handle} ({c.displayName})
                </option>
              ))}
            </select>
          </label>

          <label className="ui-field">
            <span className="ui-label">Opening Hook *</span>
            <input
              className="ui-input"
              required
              value={reelHook}
              onChange={(e) => setReelHook(e.target.value)}
              placeholder="What happened in the first 3 seconds?"
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Caption / Structure Summary</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={reelCaption}
              onChange={(e) => setReelCaption(e.target.value)}
              placeholder="Paste caption or summarize the visual payoff"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Format Tag</span>
              <input
                className="ui-input"
                value={reelFormat}
                onChange={(e) => setReelFormat(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Outlier Multiplier (x)</span>
              <input
                type="number"
                step={0.1}
                min={0.1}
                className="ui-input tabular-nums"
                value={reelOutlier}
                onChange={(e) => setReelOutlier(e.target.value)}
              />
            </label>
          </div>

          {estimatedMultiplier !== null && selectedReelCompetitor && (
            <div
              className="ux-meta-quiet"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <span>
                Estimated{' '}
                <strong className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {estimatedMultiplier.toFixed(1)}x
                </strong>{' '}
                vs @{selectedReelCompetitor.handle}’s{' '}
                {formatCompactNumber(selectedReelCompetitor.avgViews)} avg views
              </span>
              {Number(reelOutlier) !== estimatedMultiplier && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setReelOutlier(String(estimatedMultiplier))}
                >
                  Use {estimatedMultiplier.toFixed(1)}x
                </Button>
              )}
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
              gap: 8,
            }}
          >
            <label className="ui-field">
              <span className="ui-label">Views</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={reelViews}
                onChange={(e) => setReelViews(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Likes</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={reelLikes}
                onChange={(e) => setReelLikes(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Comments</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={reelComments}
                onChange={(e) => setReelComments(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Shares</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={reelShares}
                onChange={(e) => setReelShares(e.target.value)}
              />
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Reel URL (optional)</span>
            <input
              type="text"
              inputMode="url"
              className="ui-input"
              value={reelPermalink}
              onChange={(e) => setReelPermalink(e.target.value)}
              placeholder="https://www.instagram.com/reel/..."
            />
          </label>
        </form>
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — OUTLIER BREAKDOWN & NOTES MODAL
         ============================================================ */}
      <NativeDialog
        open={Boolean(inspectEntry)}
        onClose={() => setInspectEntry(null)}
        title={
          inspectEntry
            ? `@${inspectEntry.competitor.handle} · ${inspectEntry.reel.outlierScore.toFixed(1)}x Outlier`
            : 'Outlier Breakdown'
        }
        subtitle={
          inspectEntry
            ? `${inspectEntry.reel.formatTag || 'Reel'} · ${formatShortDate(inspectEntry.reel.postedAt)}`
            : undefined
        }
        size="md"
        footer={
          inspectEntry && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setInspectEntry(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={stealingId === inspectEntry.reel.id}
                leftIcon={<Sparkles size={14} aria-hidden="true" />}
                rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                onClick={() => handleStealStructure(inspectEntry)}
              >
                Steal Structure to Idea
              </Button>
            </>
          )
        }
      >
        {inspectEntry && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div
              style={{
                padding: '16px 20px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                borderLeft: '3px solid var(--branch-accent-ink, var(--accent-violet))',
              }}
            >
              <span className="ux-kicker">OPENING HOOK</span>
              <p className="ux-quote" style={{ marginTop: 6 }}>
                “{inspectEntry.reel.hookText}”
              </p>
            </div>

            <div
              className="font-mono tabular-nums"
              style={{
                display: 'flex',
                gap: '8px 18px',
                flexWrap: 'wrap',
                fontSize: 13,
                color: 'var(--text-secondary)',
              }}
            >
              <span>{formatCompactNumber(inspectEntry.reel.views)} views</span>
              <span>{formatCompactNumber(inspectEntry.reel.likes)} likes</span>
              <span>{formatCompactNumber(inspectEntry.reel.comments)} comments</span>
              <span>{formatCompactNumber(inspectEntry.reel.shares)} shares</span>
            </div>

            {inspectEntry.reel.caption && (
              <div>
                <div className="ux-focal-stat__label" style={{ marginBottom: 6 }}>
                  Original Caption
                </div>
                <p
                  style={{
                    fontSize: 13.5,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.62,
                    whiteSpace: 'pre-wrap',
                    padding: 14,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                    maxHeight: 180,
                    overflowY: 'auto',
                  }}
                >
                  {inspectEntry.reel.caption}
                </p>
              </div>
            )}

            <label className="ui-field">
              <span className="ui-label">Hook Breakdown Notes (carried into your Idea)</span>
              <textarea
                className="ui-textarea"
                rows={3}
                value={breakdownNotes[inspectEntry.reel.id] ?? ''}
                onChange={(e) =>
                  setBreakdownNotes((prev) => ({
                    ...prev,
                    [inspectEntry.reel.id]: e.target.value,
                  }))
                }
                placeholder="Why did the first 3 seconds hold attention? Pacing twist, framing, visual proof..."
              />
            </label>

            {inspectEntry.reel.permalink && (
              <div>
                <a
                  href={inspectEntry.reel.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn ui-btn--outline ui-btn--xs"
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  Open Original Reel
                </a>
              </div>
            )}
          </div>
        )}
      </NativeDialog>
    </div>
  );
}
