import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookmarkPlus,
  Edit3,
  ExternalLink,
  Flame,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ReelMetric } from '@shared/types';
import { api } from '@client/lib/api';
import {
  formatCompactNumber,
  formatPercent,
  formatShortDate,
  formatWatchTimeMs,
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

type AnalyticsTab = 'trends' | 'outliers' | 'all';

type SortKey =
  | 'hookText'
  | 'postedAt'
  | 'views'
  | 'reach'
  | 'avgWatchTimeMs'
  | 'saveRate'
  | 'shareRate'
  | 'engagementRate'
  | 'outlierScore';

interface ReelFormState {
  hookText: string;
  caption: string;
  pillarName: string;
  permalink: string;
  postedAt: string;
  durationSec: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  avgWatchTimeSec: number;
}

const DEFAULT_REEL_FORM: ReelFormState = {
  hookText: '',
  caption: '',
  pillarName: '',
  permalink: '',
  postedAt: new Date().toISOString().slice(0, 10),
  durationSec: 32,
  views: 0,
  reach: 0,
  likes: 0,
  comments: 0,
  saves: 0,
  shares: 0,
  avgWatchTimeSec: 18,
};

const TEXT_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function AnalyticsView({
  accountId,
  hub,
  onRefreshHub,
  onShowToast,
  onOpenSettings,
}: BranchViewProps) {
  const [reels, setReels] = useState<ReelMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('trends');
  const [sortKey, setSortKey] = useState<SortKey>('views');
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('descending');
  const [sortAnnouncement, setSortAnnouncement] = useState('');
  const [pillarFilter, setPillarFilter] = useState<string>('all');

  // Layer 3: Detail Inspection & Log/Edit Modals
  const [inspectReel, setInspectReel] = useState<ReelMetric | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingReel, setEditingReel] = useState<ReelMetric | null>(null);
  const [form, setForm] = useState<ReelFormState>(DEFAULT_REEL_FORM);
  const [savingReel, setSavingReel] = useState(false);
  const [savingHookId, setSavingHookId] = useState<string | null>(null);

  const captionId = useId();

  async function loadReels() {
    setLoading(true);
    try {
      const data = await api.listReels(accountId);
      setReels(data);
    } catch (err) {
      onShowToast(
        'Could not load Reels analytics',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReels();
  }, [accountId]);

  const kpis = useMemo(() => {
    const count = reels.length;
    if (count === 0) {
      return {
        totalViews: 0,
        avgReach: 0,
        avgSaveRate: 0,
        avgShareRate: 0,
        avgWatchTimeMs: 0,
        avgEngagementRate: 0,
        outlierCount: 0,
        avgSaves: 0,
        avgShares: 0,
      };
    }
    const totalViews = reels.reduce((s, r) => s + r.views, 0);
    const totalReach = reels.reduce((s, r) => s + r.reach, 0);
    const totalSaveRate = reels.reduce((s, r) => s + r.saveRate, 0);
    const totalShareRate = reels.reduce((s, r) => s + r.shareRate, 0);
    const totalWatch = reels.reduce((s, r) => s + r.avgWatchTimeMs, 0);
    const totalEng = reels.reduce((s, r) => s + r.engagementRate, 0);
    const totalSaves = reels.reduce((s, r) => s + r.saves, 0);
    const totalShares = reels.reduce((s, r) => s + r.shares, 0);
    const outlierCount = reels.filter((r) => r.isOutlier || r.outlierScore >= 2).length;

    return {
      totalViews,
      avgReach: Math.round(totalReach / count),
      avgSaveRate: totalSaveRate / count,
      avgShareRate: totalShareRate / count,
      avgWatchTimeMs: Math.round(totalWatch / count),
      avgEngagementRate: totalEng / count,
      outlierCount,
      avgSaves: Math.round(totalSaves / count),
      avgShares: Math.round(totalShares / count),
    };
  }, [reels]);

  const viralOutliers = useMemo(
    () =>
      reels
        .filter((r) => r.isOutlier || r.outlierScore >= 2)
        .sort((a, b) => b.outlierScore - a.outlierScore || b.views - a.views),
    [reels]
  );

  const chartData = useMemo(() => {
    return [...reels]
      .sort((a, b) => new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime())
      .map((r) => ({
        id: r.id,
        label: formatShortDate(r.postedAt),
        hook: r.hookText.slice(0, 36),
        views: r.views,
        reach: r.reach,
        saves: r.saves,
        shares: r.shares,
      }));
  }, [reels]);

  const pillarOptions = useMemo(() => {
    const names = new Set<string>();
    hub.brandDna.contentPillars.forEach((p) => {
      if (p.name) names.add(p.name);
    });
    reels.forEach((r) => {
      if (r.pillarName) names.add(r.pillarName);
    });
    return Array.from(names);
  }, [hub.brandDna.contentPillars, reels]);

  const filteredAndSortedReels = useMemo(() => {
    const filtered = reels.filter((r) => {
      if (pillarFilter !== 'all' && (r.pillarName ?? '') !== pillarFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'hookText') {
        cmp = TEXT_COLLATOR.compare(a.hookText, b.hookText);
      } else if (sortKey === 'postedAt') {
        cmp = new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime();
      } else {
        cmp = Number(a[sortKey] ?? 0) - Number(b[sortKey] ?? 0);
      }
      return sortDir === 'ascending' ? cmp : -cmp;
    });
  }, [reels, pillarFilter, sortKey, sortDir]);

  function handleSort(column: SortKey, label: string) {
    const nextDir: 'ascending' | 'descending' =
      sortKey === column && sortDir === 'descending' ? 'ascending' : 'descending';
    setSortKey(column);
    setSortDir(nextDir);
    setSortAnnouncement(`Reels performance sorted by ${label}, ${nextDir}.`);
  }

  function renderSortIcon(column: SortKey) {
    if (sortKey !== column) {
      return <ArrowUpDown size={13} aria-hidden="true" style={{ opacity: 0.45 }} />;
    }
    return sortDir === 'ascending' ? (
      <ArrowUp size={13} aria-hidden="true" />
    ) : (
      <ArrowDown size={13} aria-hidden="true" />
    );
  }

  function openNewReelDialog() {
    setEditingReel(null);
    setForm({
      ...DEFAULT_REEL_FORM,
      pillarName: hub.brandDna.contentPillars[0]?.name ?? '',
      postedAt: new Date().toISOString().slice(0, 10),
    });
    setDialogOpen(true);
  }

  function openEditReelDialog(reel: ReelMetric) {
    setInspectReel(null);
    setEditingReel(reel);
    setForm({
      hookText: reel.hookText,
      caption: reel.caption,
      pillarName: reel.pillarName ?? '',
      permalink: reel.permalink ?? '',
      postedAt: reel.postedAt ? reel.postedAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
      durationSec: reel.durationSec,
      views: reel.views,
      reach: reel.reach,
      likes: reel.likes,
      comments: reel.comments,
      saves: reel.saves,
      shares: reel.shares,
      avgWatchTimeSec: Number((reel.avgWatchTimeMs / 1000).toFixed(1)),
    });
    setDialogOpen(true);
  }

  async function handleSaveReel(e: React.FormEvent) {
    e.preventDefault();
    if (!form.hookText.trim()) {
      onShowToast('Opening hook is required', 'warning');
      return;
    }
    setSavingReel(true);
    try {
      const payload = {
        hookText: form.hookText.trim(),
        caption: form.caption.trim() || form.hookText.trim(),
        pillarName: form.pillarName || null,
        permalink: form.permalink.trim() || null,
        postedAt: new Date(form.postedAt).toISOString(),
        durationSec: Math.max(1, Number(form.durationSec) || 30),
        views: Math.max(0, Number(form.views) || 0),
        reach: Math.max(0, Number(form.reach) || 0),
        likes: Math.max(0, Number(form.likes) || 0),
        comments: Math.max(0, Number(form.comments) || 0),
        saves: Math.max(0, Number(form.saves) || 0),
        shares: Math.max(0, Number(form.shares) || 0),
        avgWatchTimeMs: Math.max(0, Math.round((Number(form.avgWatchTimeSec) || 0) * 1000)),
      };

      if (editingReel) {
        await api.updateReel(editingReel.id, payload);
        onShowToast('Reel metrics updated', 'success');
      } else {
        await api.createReel(accountId, payload);
        onShowToast('Reel metrics logged', 'success');
      }
      setDialogOpen(false);
      await loadReels();
      await onRefreshHub();
    } catch (err) {
      onShowToast(
        'Failed to save Reel metrics',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingReel(false);
    }
  }

  async function handleDeleteReel(reel: ReelMetric) {
    try {
      await api.deleteReel(reel.id);
      setReels((prev) => prev.filter((r) => r.id !== reel.id));
      if (inspectReel?.id === reel.id) setInspectReel(null);
      await onRefreshHub();
      onShowToast('Reel deleted', 'info');
    } catch (err) {
      onShowToast(
        'Could not delete Reel',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handleSyncMeta() {
    setSyncing(true);
    try {
      const result = await api.syncAccount(accountId);
      await loadReels();
      await onRefreshHub();
      if (result.warnings && result.warnings.length > 0) {
        onShowToast('Sync completed with notes', 'warning', result.warnings[0]);
      } else {
        onShowToast(
          'Insights synced',
          'success',
          `Imported/updated ${result.reelsImported} Reels via ${result.sourceUsed}.`
        );
      }
    } catch (err) {
      onShowToast(
        'Meta Insights sync notice',
        'warning',
        err instanceof Error
          ? `${err.message} — configure your Meta API token in Settings.`
          : 'Configure your Meta API token in Settings.'
      );
      onOpenSettings('meta');
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveHookToLibrary(reel: ReelMetric) {
    setSavingHookId(reel.id);
    try {
      await api.createHook(accountId, {
        category: 'hook',
        text: reel.hookText,
        templateFormula: 'Proven Reel opening hook',
        pillarName: reel.pillarName ?? hub.brandDna.contentPillars[0]?.name ?? 'General',
        performanceTag: reel.outlierScore >= 2 ? 'viral' : reel.saveRate >= 3 ? 'high-save' : 'tested',
        notes: `Saved from Reel (${formatCompactNumber(reel.views)} views, ${reel.outlierScore.toFixed(1)}x outlier).`,
      });
      await onRefreshHub();
      onShowToast(
        'Opening hook saved to Library',
        'success',
        'Available in Calendar & Hooks and Script Studio.'
      );
    } catch (err) {
      onShowToast(
        'Failed to save hook',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingHookId(null);
    }
  }

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — PERFORMANCE SPOTLIGHT HERO
         ============================================================ */}
      <section className="ux-hero" aria-label="Reel Performance Spotlight">
        <div className="ux-hero__top">
          <span className="ux-kicker">
            <TrendingUp size={12} aria-hidden="true" />
            <span>PERFORMANCE SPOTLIGHT · {reels.length} REELS TRACKED</span>
          </span>
          <div className="ux-hero__actions">
            <Button
              variant="secondary"
              size="sm"
              loading={syncing}
              leftIcon={<RefreshCw size={14} aria-hidden="true" />}
              onClick={handleSyncMeta}
            >
              Sync Meta Insights
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={14} aria-hidden="true" />}
              onClick={openNewReelDialog}
            >
              Log Reel
            </Button>
          </div>
        </div>

        {/* Giant Focal Signal Row */}
        <div className="ux-focal-row">
          <div className="ux-focal-group">
            <div className="ux-focal-stat">
              <span className="ux-focal-stat__label">Total Views</span>
              <span className="ux-hero-numeral">{formatCompactNumber(kpis.totalViews)}</span>
            </div>

            <div className="ux-focal-stat">
              <span className="ux-focal-stat__label">Engagement Rate</span>
              <span className="ux-sub-numeral" style={{ color: 'var(--accent-emerald)' }}>
                {formatPercent(kpis.avgEngagementRate)}
              </span>
            </div>

            <div className="ux-focal-stat">
              <span className="ux-focal-stat__label">Viral Outliers (≥2x)</span>
              <span className="ux-sub-numeral" style={{ color: 'var(--accent-amber)' }}>
                {kpis.outlierCount}
                <span
                  style={{
                    fontSize: 15,
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                    marginLeft: 8,
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  {kpis.outlierCount === 1 ? 'breakout' : 'breakouts'}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Quiet 4-Stat Inline Ribbon */}
        <div className="ux-stat-ribbon">
          <div className="ux-stat-ribbon__item">
            <span className="ux-stat-ribbon__label">Avg Reach</span>
            <span className="ux-stat-ribbon__value">{formatCompactNumber(kpis.avgReach)}</span>
            <span className="ux-stat-ribbon__hint">Unique accounts / reel</span>
          </div>
          <div className="ux-stat-ribbon__item">
            <span className="ux-stat-ribbon__label">Save Rate</span>
            <span className="ux-stat-ribbon__value">{formatPercent(kpis.avgSaveRate)}</span>
            <span className="ux-stat-ribbon__hint">~{formatCompactNumber(kpis.avgSaves)} saves / reel</span>
          </div>
          <div className="ux-stat-ribbon__item">
            <span className="ux-stat-ribbon__label">Share Rate</span>
            <span className="ux-stat-ribbon__value">{formatPercent(kpis.avgShareRate)}</span>
            <span className="ux-stat-ribbon__hint">~{formatCompactNumber(kpis.avgShares)} shares / reel</span>
          </div>
          <div className="ux-stat-ribbon__item">
            <span className="ux-stat-ribbon__label">Avg Watch Time</span>
            <span className="ux-stat-ribbon__value">{formatWatchTimeMs(kpis.avgWatchTimeMs)}</span>
            <span className="ux-stat-ribbon__hint">Retention anchor</span>
          </div>
        </div>
      </section>

      {/* ============================================================
          LAYER 2 — FOCUSED SEGMENTED VIEW
         ============================================================ */}
      <div className="ux-layer-bar">
        <LayerTabs
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Analytics views"
          options={[
            { id: 'trends', label: 'Trends' },
            { id: 'outliers', label: 'Viral Outliers', count: viralOutliers.length },
            { id: 'all', label: 'All Reels', count: reels.length },
          ]}
        />

        {activeTab === 'all' && (
          <select
            className="ui-select"
            style={{ width: 'auto', minWidth: 165, padding: '6px 12px', fontSize: 12.5 }}
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value)}
            aria-label="Filter Reels by content pillar"
          >
            <option value="all">All Pillars</option>
            {pillarOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* TAB 1: TRENDS */}
      {activeTab === 'trends' && (
        <>
          {loading ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading performance trends…
            </div>
          ) : chartData.length === 0 ? (
            <EmptyState
              icon={<TrendingUp size={22} aria-hidden="true" />}
              title="No Reels tracked yet"
              description="Sync Meta Insights or log your first Reel metrics to chart views, reach, saves, and shares over time."
              action={
                <Button variant="primary" size="sm" onClick={openNewReelDialog}>
                  Log First Reel
                </Button>
              }
            />
          ) : (
            <div className="ux-grid-2">
              <Card
                title="Views & Reach Trajectory"
                subtitle="Chronological distribution across published Reels"
                padding="lg"
              >
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--accent-amber)" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="var(--accent-amber)" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="reachFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--accent-cyan)" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="var(--accent-cyan)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="label"
                        stroke="var(--text-muted)"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="var(--text-muted)"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        tickFormatter={(v) => formatCompactNumber(Number(v))}
                        tickLine={false}
                        axisLine={false}
                        width={48}
                      />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--text-primary)',
                          fontSize: 12,
                        }}
                        formatter={(value: number | string) => formatCompactNumber(Number(value))}
                      />
                      <Area
                        type="monotone"
                        dataKey="views"
                        name="Views"
                        stroke="var(--accent-amber)"
                        strokeWidth={2.2}
                        fill="url(#viewsFill)"
                      />
                      <Area
                        type="monotone"
                        dataKey="reach"
                        name="Reach"
                        stroke="var(--accent-cyan)"
                        strokeWidth={2}
                        fill="url(#reachFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card
                title="Saves vs Shares"
                subtitle="High-intent signals powering non-follower reach"
                padding="lg"
              >
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="label"
                        stroke="var(--text-muted)"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="var(--text-muted)"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        tickFormatter={(v) => formatCompactNumber(Number(v))}
                        tickLine={false}
                        axisLine={false}
                        width={46}
                      />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--text-primary)',
                          fontSize: 12,
                        }}
                        formatter={(value: number | string) => formatCompactNumber(Number(value))}
                      />
                      <Bar dataKey="saves" name="Saves" fill="var(--accent-violet)" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="shares" name="Shares" fill="var(--accent-emerald)" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {/* TAB 2: VIRAL OUTLIERS */}
      {activeTab === 'outliers' && (
        <>
          {viralOutliers.length === 0 ? (
            <EmptyState
              icon={<Flame size={22} aria-hidden="true" />}
              title="No ≥2.0x viral outliers detected yet"
              description="As you log or sync Reels, any video performing at least 2x above your baseline will spotlight here so you can save its winning hook."
              action={
                <Button variant="primary" size="sm" onClick={openNewReelDialog}>
                  Log Reel Metrics
                </Button>
              }
            />
          ) : (
            <div className="ux-grid-2">
              {viralOutliers.map((reel) => (
                <div
                  key={reel.id}
                  className="ux-card ux-card--interactive ux-card--accent"
                  style={{ '--card-accent': 'var(--accent-amber)' } as React.CSSProperties}
                  onClick={() => setInspectReel(reel)}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {reel.pillarName && <Badge tone="neutral" size="sm">{reel.pillarName}</Badge>}
                      <span className="ux-meta-quiet font-mono">
                        {formatShortDate(reel.postedAt)} · {reel.durationSec}s
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexShrink: 0 }}>
                      <span className="ux-sub-numeral" style={{ color: 'var(--accent-amber)' }}>
                        {reel.outlierScore.toFixed(1)}x
                      </span>
                      <span className="ux-kicker" style={{ color: 'var(--accent-amber)' }}>
                        VIRAL
                      </span>
                    </div>
                  </div>

                  <p className="ux-quote--card">“{reel.hookText}”</p>

                  <div
                    className="font-mono tabular-nums"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 18,
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      <strong style={{ color: 'var(--text-primary)' }}>{formatCompactNumber(reel.views)}</strong> views
                    </span>
                    <span>
                      <strong style={{ color: 'var(--accent-emerald)' }}>{formatPercent(reel.saveRate)}</strong> saves
                    </span>
                    <span>
                      <strong style={{ color: 'var(--text-primary)' }}>{formatWatchTimeMs(reel.avgWatchTimeMs)}</strong> watch
                    </span>
                  </div>

                  <div className="ux-card__footer" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={savingHookId === reel.id}
                      leftIcon={<BookmarkPlus size={14} aria-hidden="true" />}
                      onClick={() => handleSaveHookToLibrary(reel)}
                    >
                      Save Hook to Library
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setInspectReel(reel)}>
                      Inspect
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 3: ALL REELS */}
      {activeTab === 'all' && (
        <Card padding="none">
          <div role="status" className="sr-only">
            {sortAnnouncement}
          </div>

          {loading ? (
            <div style={{ padding: 32, color: 'var(--text-muted)', textAlign: 'center' }}>
              Loading Reels performance…
            </div>
          ) : filteredAndSortedReels.length === 0 ? (
            <div style={{ padding: 24 }}>
              <EmptyState
                compact
                icon={<TrendingUp size={20} aria-hidden="true" />}
                title="No Reels match this pillar"
                description="Switch the pillar filter or log a new Reel."
                action={
                  <Button variant="primary" size="sm" onClick={openNewReelDialog}>
                    Log Reel
                  </Button>
                }
              />
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={captionId}
              className="table-wrapper"
              style={{ border: 0, borderRadius: 0 }}
            >
              <table className="data-table">
                <caption id={captionId}>
                  Click any row to inspect full retention breakdown or edit metrics · {filteredAndSortedReels.length} of{' '}
                  {reels.length} Reels
                </caption>
                <thead>
                  <tr>
                    <th scope="col" aria-sort={sortKey === 'hookText' ? sortDir : undefined} style={{ minWidth: 280 }}>
                      <button type="button" onClick={() => handleSort('hookText', 'Opening Hook')}>
                        Opening Hook {renderSortIcon('hookText')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'views' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('views', 'Views')}>
                        Views {renderSortIcon('views')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'avgWatchTimeMs' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('avgWatchTimeMs', 'Watch Time')}>
                        Watch {renderSortIcon('avgWatchTimeMs')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'saveRate' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('saveRate', 'Save Rate')}>
                        Save % {renderSortIcon('saveRate')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'shareRate' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('shareRate', 'Share Rate')}>
                        Share % {renderSortIcon('shareRate')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'outlierScore' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('outlierScore', 'Outlier')}>
                        Outlier {renderSortIcon('outlierScore')}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === 'postedAt' ? sortDir : undefined}>
                      <button type="button" onClick={() => handleSort('postedAt', 'Posted Date')}>
                        Posted {renderSortIcon('postedAt')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAndSortedReels.map((reel) => {
                    const isViral = reel.isOutlier || reel.outlierScore >= 2;
                    return (
                      <tr
                        key={reel.id}
                        className="ux-row-clickable"
                        onClick={() => setInspectReel(reel)}
                      >
                        <th scope="row" style={{ maxWidth: 360 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <span
                              style={{
                                fontWeight: 600,
                                fontSize: 13.5,
                                color: 'var(--text-primary)',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {reel.hookText}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {reel.pillarName && (
                                <Badge tone="neutral" size="sm">
                                  {reel.pillarName}
                                </Badge>
                              )}
                              <span className="font-mono tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                {reel.durationSec}s
                              </span>
                            </div>
                          </div>
                        </th>
                        <td className="font-mono tabular-nums" style={{ fontWeight: 600 }}>
                          {formatCompactNumber(reel.views)}
                        </td>
                        <td className="font-mono tabular-nums">
                          {formatWatchTimeMs(reel.avgWatchTimeMs)}
                        </td>
                        <td className="font-mono tabular-nums">
                          {formatPercent(reel.saveRate)}
                        </td>
                        <td className="font-mono tabular-nums">
                          {formatPercent(reel.shareRate)}
                        </td>
                        <td>
                          {isViral ? (
                            <Badge tone="viral" size="sm" className="font-mono tabular-nums">
                              <Flame size={11} aria-hidden="true" />
                              {reel.outlierScore.toFixed(1)}x
                            </Badge>
                          ) : (
                            <span className="font-mono tabular-nums ux-meta-quiet">
                              {reel.outlierScore.toFixed(1)}x
                            </span>
                          )}
                        </td>
                        <td className="tabular-nums ux-meta-quiet" style={{ whiteSpace: 'nowrap' }}>
                          {formatShortDate(reel.postedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ============================================================
          LAYER 3 — REEL DETAIL BREAKDOWN MODAL
         ============================================================ */}
      <NativeDialog
        open={Boolean(inspectReel)}
        onClose={() => setInspectReel(null)}
        title="Reel Performance Breakdown"
        subtitle={
          inspectReel
            ? `${inspectReel.pillarName || 'General'} · Posted ${formatShortDate(inspectReel.postedAt)} · ${inspectReel.durationSec}s`
            : undefined
        }
        size="lg"
        footer={
          inspectReel && (
            <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 size={14} aria-hidden="true" />}
                onClick={() => handleDeleteReel(inspectReel)}
              >
                Delete
              </Button>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  variant="outline"
                  size="sm"
                  loading={savingHookId === inspectReel.id}
                  leftIcon={<BookmarkPlus size={14} aria-hidden="true" />}
                  onClick={() => handleSaveHookToLibrary(inspectReel)}
                >
                  Save Hook
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Edit3 size={14} aria-hidden="true" />}
                  onClick={() => openEditReelDialog(inspectReel)}
                >
                  Edit Metrics
                </Button>
              </div>
            </div>
          )
        }
      >
        {inspectReel && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <span className="ux-kicker">OPENING HOOK (0–3S)</span>
              <p className="ux-quote" style={{ marginTop: 8 }}>
                “{inspectReel.hookText}”
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 12,
                padding: 16,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="ux-stat-ribbon__label">Views</div>
                <div className="ux-stat-ribbon__value">{formatCompactNumber(inspectReel.views)}</div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Reach</div>
                <div className="ux-stat-ribbon__value">{formatCompactNumber(inspectReel.reach)}</div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Avg Watch</div>
                <div className="ux-stat-ribbon__value">{formatWatchTimeMs(inspectReel.avgWatchTimeMs)}</div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Outlier</div>
                <div className="ux-stat-ribbon__value" style={{ color: 'var(--accent-amber)' }}>
                  {inspectReel.outlierScore.toFixed(1)}x
                </div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Saves</div>
                <div className="ux-stat-ribbon__value">
                  {formatCompactNumber(inspectReel.saves)} ({formatPercent(inspectReel.saveRate)})
                </div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Shares</div>
                <div className="ux-stat-ribbon__value">
                  {formatCompactNumber(inspectReel.shares)} ({formatPercent(inspectReel.shareRate)})
                </div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Likes</div>
                <div className="ux-stat-ribbon__value">{formatCompactNumber(inspectReel.likes)}</div>
              </div>
              <div>
                <div className="ux-stat-ribbon__label">Engagement</div>
                <div className="ux-stat-ribbon__value" style={{ color: 'var(--accent-emerald)' }}>
                  {formatPercent(inspectReel.engagementRate)}
                </div>
              </div>
            </div>

            {inspectReel.caption && (
              <div>
                <div className="ux-focal-stat__label" style={{ marginBottom: 6 }}>
                  Caption
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  {inspectReel.caption}
                </p>
              </div>
            )}

            {inspectReel.permalink && (
              <div>
                <a
                  href={inspectReel.permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="ui-btn ui-btn--outline ui-btn--sm"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Open on Instagram
                </a>
              </div>
            )}
          </div>
        )}
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — LOG / EDIT REEL METRICS MODAL
         ============================================================ */}
      <NativeDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingReel ? 'Edit Reel Private Metrics' : 'Log Reel Metrics'}
        subtitle="Record Instagram Insights to keep trends and outlier multipliers accurate."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={savingReel} onClick={handleSaveReel}>
              {editingReel ? 'Update Metrics' : 'Save Reel'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveReel} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label className="ui-field">
            <span className="ui-label">Opening Hook (0–3s) *</span>
            <input
              className="ui-input"
              required
              value={form.hookText}
              onChange={(e) => setForm((f) => ({ ...f, hookText: e.target.value }))}
              placeholder="Exact spoken or on-screen hook line..."
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Caption</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={form.caption}
              onChange={(e) => setForm((f) => ({ ...f, caption: e.target.value }))}
              placeholder="Full caption or summary"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={form.pillarName}
                onChange={(e) => setForm((f) => ({ ...f, pillarName: e.target.value }))}
              >
                <option value="">Unassigned</option>
                {pillarOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Posted Date</span>
              <input
                type="date"
                className="ui-input"
                value={form.postedAt}
                onChange={(e) => setForm((f) => ({ ...f, postedAt: e.target.value }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Duration (sec)</span>
              <input
                type="number"
                min={1}
                className="ui-input tabular-nums"
                value={form.durationSec}
                onChange={(e) => setForm((f) => ({ ...f, durationSec: Number(e.target.value) }))}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Views</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.views}
                onChange={(e) => setForm((f) => ({ ...f, views: Number(e.target.value) }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Reach</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.reach}
                onChange={(e) => setForm((f) => ({ ...f, reach: Number(e.target.value) }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Avg Watch (sec)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                className="ui-input tabular-nums"
                value={form.avgWatchTimeSec}
                onChange={(e) =>
                  setForm((f) => ({ ...f, avgWatchTimeSec: Number(e.target.value) }))
                }
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Likes</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.likes}
                onChange={(e) => setForm((f) => ({ ...f, likes: Number(e.target.value) }))}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 2fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Comments</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.comments}
                onChange={(e) => setForm((f) => ({ ...f, comments: Number(e.target.value) }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Saves</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.saves}
                onChange={(e) => setForm((f) => ({ ...f, saves: Number(e.target.value) }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Shares</span>
              <input
                type="number"
                min={0}
                className="ui-input tabular-nums"
                value={form.shares}
                onChange={(e) => setForm((f) => ({ ...f, shares: Number(e.target.value) }))}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Instagram Permalink (optional)</span>
              <input
                type="url"
                className="ui-input"
                value={form.permalink}
                onChange={(e) => setForm((f) => ({ ...f, permalink: e.target.value }))}
                placeholder="https://www.instagram.com/reel/..."
              />
            </label>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
