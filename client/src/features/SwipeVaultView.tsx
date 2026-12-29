import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ExternalLink,
  Globe,
  Link2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { SwipeItem, SwipePlatform } from '@shared/types';
import { api } from '@client/lib/api';
import { formatCompactNumber, formatShortDate } from '@client/lib/format';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  type BadgeTone,
  Button,
  EmptyState,
  NativeDialog,
} from '@client/components/ui/Primitives';

const PLATFORM_PILLS: Array<{ id: 'all' | SwipePlatform; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'x', label: 'X' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'web', label: 'Web' },
];

const PLATFORM_LABELS: Record<SwipePlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  x: 'X',
  reddit: 'Reddit',
  web: 'Web',
  other: 'Reference',
};

function getPlatformTone(platform: SwipePlatform): BadgeTone {
  switch (platform) {
    case 'instagram':
      return 'viral';
    case 'youtube':
      return 'danger';
    case 'tiktok':
      return 'brand';
    case 'x':
      return 'neutral';
    case 'reddit':
      return 'warning';
    case 'web':
      return 'success';
    default:
      return 'neutral';
  }
}

function normalizeUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function SwipeVaultView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [items, setItems] = useState<SwipeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const defaultPillar = hub.brandDna.contentPillars[0]?.name ?? '';

  // Layer 1: Centered URL Dissector Command Bar
  const [urlInput, setUrlInput] = useState('');
  const [ingestPillar, setIngestPillar] = useState(defaultPillar);
  const [fetchingUrl, setFetchingUrl] = useState(false);

  // Quiet Filters
  const [platformFilter, setPlatformFilter] = useState<'all' | SwipePlatform>('all');
  const [search, setSearch] = useState('');

  // Layer 3: Detail Inspection & Notes Modal
  const [activeItem, setActiveItem] = useState<SwipeItem | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editFormatTag, setEditFormatTag] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [remixingId, setRemixingId] = useState<string | null>(null);
  const [lastRemixed, setLastRemixed] = useState<{ swipeId: string; ideaId: string } | null>(null);

  // Layer 3: Manual Add Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPlatform, setManualPlatform] = useState<SwipePlatform>('instagram');
  const [manualUrl, setManualUrl] = useState('');
  const [manualAuthor, setManualAuthor] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualHook, setManualHook] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [manualFormat, setManualFormat] = useState('Visual Hook + Voiceover');
  const [manualPillar, setManualPillar] = useState(defaultPillar);
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const manualFormId = useId();

  async function loadItems() {
    setLoading(true);
    try {
      const data = await api.listSwipeItems(accountId);
      setItems(data);
    } catch (err) {
      onShowToast(
        'Failed to load Swipe Vault',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setIngestPillar(hub.brandDna.contentPillars[0]?.name ?? '');
    setManualPillar(hub.brandDna.contentPillars[0]?.name ?? '');
    setPlatformFilter('all');
    setSearch('');
    setActiveItem(null);
    setConfirmDelete(false);
    void loadItems();
  }, [accountId]);

  useEffect(() => {
    if (!selectedItemId || items.length === 0) return;
    const match = items.find((it) => it.id === selectedItemId);
    if (match) {
      openItemDetail(match);
    }
  }, [selectedItemId, items]);

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const item of items) {
      counts[item.platform] = (counts[item.platform] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.hookExtracted.toLowerCase().includes(q) ||
        item.captionOrTranscript.toLowerCase().includes(q) ||
        item.authorHandle.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.formatTag.toLowerCase().includes(q)
      );
    });
  }, [items, platformFilter, search]);

  const isFiltering = platformFilter !== 'all' || search.trim().length > 0;
  const hasUnsavedDetailChanges = Boolean(
    activeItem && (editNotes !== activeItem.notes || editFormatTag !== activeItem.formatTag)
  );

  function openItemDetail(item: SwipeItem) {
    setActiveItem(item);
    setEditNotes(item.notes);
    setEditFormatTag(item.formatTag);
    setConfirmDelete(false);
  }

  async function handleFetchUrl(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeUrlInput(urlInput);
    if (!normalized) {
      onShowToast('Paste a valid URL first', 'warning', 'Example: instagram.com/reel/... or youtube.com/...');
      return;
    }
    setFetchingUrl(true);
    try {
      const res = await api.fetchSwipeUrl(accountId, {
        url: normalized,
        pillarTag: ingestPillar || undefined,
      });
      setUrlInput('');
      await loadItems();
      await onRefreshHub();
      onShowToast(
        `Captured via ${res.fetchedVia}`,
        res.warning ? 'warning' : 'success',
        res.warning ?? `Extracted opening hook from ${PLATFORM_LABELS[res.item.platform] ?? res.item.platform}.`
      );
    } catch (err) {
      onShowToast(
        'URL ingestion failed',
        'error',
        err instanceof Error ? err.message : 'Use Add Manually as a fallback.'
      );
    } finally {
      setFetchingUrl(false);
    }
  }

  async function handleSaveActiveNotes() {
    if (!activeItem) return;
    setSavingNotes(true);
    try {
      const updated = await api.updateSwipeItem(activeItem.id, {
        notes: editNotes,
        formatTag: editFormatTag,
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setActiveItem(updated);
      onShowToast('Swipe notes saved', 'success');
    } catch (err) {
      onShowToast(
        'Could not update swipe item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleDeleteSwipe(item: SwipeItem) {
    setDeleting(true);
    try {
      await api.deleteSwipeItem(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (activeItem?.id === item.id) {
        setActiveItem(null);
        setConfirmDelete(false);
      }
      await onRefreshHub();
      onShowToast('Swipe item deleted', 'info');
    } catch (err) {
      onShowToast(
        'Could not delete item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleRemixToIdea(item: SwipeItem) {
    setRemixingId(item.id);
    try {
      const idea = await api.remixSwipeToIdea(item.id, {
        pillarName: item.pillarTag || hub.brandDna.contentPillars[0]?.name || undefined,
      });
      setLastRemixed({ swipeId: item.id, ideaId: idea.id });
      await onRefreshHub();
      onShowToast(
        'Remixed into Reel Idea',
        'success',
        `"${idea.title}" added to your Ideas backlog.`
      );
    } catch (err) {
      onShowToast(
        'Could not remix swipe item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setRemixingId(null);
    }
  }

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manualTitle.trim() && !manualHook.trim()) {
      onShowToast('Add a title or opening hook', 'warning');
      return;
    }
    setSavingManual(true);
    try {
      const normalizedManualUrl = normalizeUrlInput(manualUrl) ?? 'https://instagram.com';
      await api.createSwipeItem(accountId, {
        sourceUrl: normalizedManualUrl,
        platform: manualPlatform,
        authorHandle: manualAuthor.trim().replace(/^@/, '') || 'creator',
        title: manualTitle.trim() || manualHook.trim().slice(0, 60),
        hookExtracted: manualHook.trim(),
        captionOrTranscript: manualCaption.trim(),
        formatTag: manualFormat.trim() || 'Short-Form Video',
        pillarTag: manualPillar,
        notes: manualNotes.trim(),
        fetchedVia: 'manual',
      });
      setManualOpen(false);
      setManualUrl('');
      setManualAuthor('');
      setManualTitle('');
      setManualHook('');
      setManualCaption('');
      setManualNotes('');
      await loadItems();
      await onRefreshHub();
      onShowToast('Swipe item saved manually', 'success');
    } catch (err) {
      onShowToast(
        'Failed to save swipe item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingManual(false);
    }
  }

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — CALM CENTERED URL DISSECTOR COMMAND BAR
         ============================================================ */}
      <section
        className="ux-hero"
        style={{ alignItems: 'center', textAlign: 'center' }}
        aria-label="URL Dissector"
      >
        <span className="ux-kicker">
          <Globe size={12} aria-hidden="true" />
          <span>
            {loading && items.length === 0
              ? 'AGENT-REACH URL DISSECTOR · LOADING VAULT'
              : `AGENT-REACH URL DISSECTOR · ${items.length} SAVED ${items.length === 1 ? 'REFERENCE' : 'REFERENCES'}`}
          </span>
        </span>

        <h2 className="ux-headline" style={{ maxWidth: 660 }}>
          Drop any Reel, Short, or post to extract its{' '}
          <span className="ux-serif-accent">winning hook</span>.
        </h2>

        <form
          onSubmit={handleFetchUrl}
          style={{
            width: '100%',
            maxWidth: 800,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="ux-command-bar" style={{ flexWrap: 'wrap' }}>
            <Link2
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--text-muted)', flexShrink: 0 }}
            />
            <input
              type="text"
              inputMode="url"
              className="ux-command-bar__input"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste any IG Reel, YouTube, X, or Reddit link..."
              aria-label="Inspiration URL to analyze"
            />
            <select
              className="ui-select"
              style={{
                width: 'auto',
                minWidth: 132,
                borderRadius: 'var(--radius-full)',
                padding: '6px 12px',
                fontSize: 12,
              }}
              value={ingestPillar}
              onChange={(e) => setIngestPillar(e.target.value)}
              aria-label="Target content pillar"
            >
              <option value="">Auto Pillar</option>
              {hub.brandDna.contentPillars.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              variant="primary"
              size="md"
              style={{ borderRadius: 'var(--radius-full)' }}
              loading={fetchingUrl}
            >
              Analyze URL
            </Button>
          </div>
        </form>

        {/* Quiet Filter Strip + Manual Modal Trigger */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
            paddingTop: 14,
            borderTop: '1px solid var(--atmo-hairline-faint, var(--border-subtle))',
          }}
        >
          <div className="ux-chip-row" role="group" aria-label="Filter references by platform">
            {PLATFORM_PILLS.map((pill) => {
              const count = platformCounts[pill.id] ?? 0;
              const active = platformFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  className={`ux-chip ${active ? 'ux-chip--active' : ''}`}
                  onClick={() => setPlatformFilter(pill.id)}
                >
                  <span>{pill.label}</span>
                  {pill.id !== 'all' && count > 0 && (
                    <span
                      className="font-mono tabular-nums"
                      style={{ fontSize: 10.5, opacity: 0.7 }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', minWidth: 196 }}>
              <Search
                size={13}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="ui-input"
                style={{
                  paddingLeft: 32,
                  paddingRight: search ? 28 : 12,
                  height: 32,
                  fontSize: 12.5,
                  borderRadius: 'var(--radius-full)',
                }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search vault..."
                aria-label="Search swipe vault"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'grid',
                    placeItems: 'center',
                    padding: 2,
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
            <Button
              variant="outline"
              size="xs"
              style={{ borderRadius: 'var(--radius-full)', height: 32 }}
              leftIcon={<Plus size={13} aria-hidden="true" />}
              onClick={() => setManualOpen(true)}
            >
              Add Manually
            </Button>
          </div>
        </div>
      </section>

      {/* ============================================================
          LAYER 2 — AIRY 2-COLUMN EDITORIAL GALLERY
         ============================================================ */}
      {!loading && isFiltering && (
        <div className="ux-layer-bar" style={{ marginTop: -12 }}>
          <span className="ux-meta-quiet font-mono tabular-nums">
            Showing {filteredItems.length} of {items.length} references
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setPlatformFilter('all');
              setSearch('');
            }}
          >
            Reset Filters
          </Button>
        </div>
      )}

      {loading ? (
        <div className="ux-grid-2" aria-busy="true" aria-label="Loading swipe references">
          {[0, 1].map((idx) => (
            <div key={idx} className="ux-card" style={{ minHeight: 204, opacity: 0.6 }}>
              <div
                style={{
                  height: 16,
                  width: '36%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
              <div
                style={{
                  height: 24,
                  width: '78%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
              <div
                style={{
                  height: 40,
                  width: '90%',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                }}
              />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={22} aria-hidden="true" />}
          title={isFiltering ? 'No swipe references match' : 'Your Swipe Vault is clear'}
          description={
            isFiltering
              ? 'Try another platform pill or clear your search query to see all saved references.'
              : 'Paste any Instagram, YouTube, X, or Reddit link above — or add a manual swipe card to start your remix library.'
          }
          action={
            isFiltering ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPlatformFilter('all');
                  setSearch('');
                }}
              >
                Clear Filters
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => setManualOpen(true)}>
                Add Manually
              </Button>
            )
          }
        />
      ) : (
        <div className="ux-grid-2">
          {filteredItems.map((item) => {
            const justRemixed = lastRemixed?.swipeId === item.id;
            const hasDistinctHook =
              Boolean(item.hookExtracted.trim()) &&
              item.hookExtracted.trim().toLowerCase() !== item.title.trim().toLowerCase();
            const whyWorked = item.notes.trim();
            const fallbackTakeaway = item.captionOrTranscript.trim() || item.formatTag;

            return (
              <article
                key={item.id}
                tabIndex={0}
                aria-label={`${PLATFORM_LABELS[item.platform] ?? item.platform} reference: ${item.title}`}
                className="ux-card ux-card--interactive"
                onClick={() => openItemDetail(item)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    openItemDetail(item);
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <Badge tone={getPlatformTone(item.platform)} size="sm">
                      {PLATFORM_LABELS[item.platform] ?? item.platform}
                    </Badge>
                    {item.pillarTag && (
                      <Badge tone="neutral" size="sm">
                        {item.pillarTag}
                      </Badge>
                    )}
                  </div>
                  <span className="ux-meta-quiet font-mono tabular-nums">
                    @{item.authorHandle.replace(/^@/, '')} · {formatShortDate(item.createdAt)}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h3
                    className="font-display"
                    style={{
                      fontSize: 17.5,
                      fontWeight: 700,
                      lineHeight: 1.28,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.title}
                  </h3>
                  {hasDistinctHook && (
                    <p
                      className="ux-quote--card"
                      style={{
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      “{item.hookExtracted}”
                    </p>
                  )}
                </div>

                {(whyWorked || fallbackTakeaway) && (
                  <p
                    className="ux-meta-quiet"
                    style={{
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {whyWorked ? (
                      <>
                        <span style={{ color: 'var(--text-muted)', marginRight: 6 }}>
                          Why it worked:
                        </span>
                        {whyWorked}
                      </>
                    ) : (
                      fallbackTakeaway
                    )}
                  </p>
                )}

                <div className="ux-card__footer" onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={remixingId === item.id}
                      leftIcon={<Sparkles size={13} aria-hidden="true" />}
                      rightIcon={<ArrowRight size={13} aria-hidden="true" />}
                      onClick={() => handleRemixToIdea(item)}
                    >
                      Remix to Idea
                    </Button>
                    {justRemixed && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onNavigateBranch('ideas', lastRemixed.ideaId)}
                      >
                        View Idea
                      </Button>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => openItemDetail(item)}>
                    Inspect
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ============================================================
          LAYER 3 — SWIPE DETAIL SHEET MODAL
         ============================================================ */}
      <NativeDialog
        open={Boolean(activeItem)}
        onClose={() => {
          setActiveItem(null);
          setConfirmDelete(false);
        }}
        title={activeItem?.title || 'Swipe Reference'}
        subtitle={
          activeItem
            ? `@${activeItem.authorHandle.replace(/^@/, '')} · ${PLATFORM_LABELS[activeItem.platform] ?? activeItem.platform} · captured via ${activeItem.fetchedVia} · ${formatShortDate(activeItem.createdAt)}`
            : undefined
        }
        size="lg"
        footer={
          activeItem && (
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
              {confirmDelete ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={deleting}
                    onClick={() => handleDeleteSwipe(activeItem)}
                  >
                    Confirm Delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 size={14} aria-hidden="true" />}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </Button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={savingNotes}
                  disabled={!hasUnsavedDetailChanges}
                  leftIcon={<Save size={14} aria-hidden="true" />}
                  onClick={handleSaveActiveNotes}
                >
                  {hasUnsavedDetailChanges ? 'Save Notes' : 'Saved'}
                </Button>
                {lastRemixed?.swipeId === activeItem.id && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const ideaId = lastRemixed.ideaId;
                      setActiveItem(null);
                      onNavigateBranch('ideas', ideaId);
                    }}
                  >
                    View Idea
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  loading={remixingId === activeItem.id}
                  leftIcon={<Sparkles size={14} aria-hidden="true" />}
                  rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                  onClick={() => handleRemixToIdea(activeItem)}
                >
                  Remix to Idea
                </Button>
              </div>
            </div>
          )
        }
      >
        {activeItem && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Badge tone={getPlatformTone(activeItem.platform)} size="sm">
                {PLATFORM_LABELS[activeItem.platform] ?? activeItem.platform}
              </Badge>
              {activeItem.pillarTag && (
                <Badge tone="neutral" size="sm">
                  {activeItem.pillarTag}
                </Badge>
              )}
              {activeItem.formatTag && (
                <Badge tone="neutral" size="sm">
                  {activeItem.formatTag}
                </Badge>
              )}
            </div>

            {activeItem.hookExtracted && (
              <div
                style={{
                  padding: '16px 20px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                  borderLeft: '3px solid var(--branch-accent-ink, var(--accent-cyan))',
                }}
              >
                <span className="ux-kicker">EXTRACTED OPENING HOOK</span>
                <p className="ux-quote" style={{ marginTop: 6 }}>
                  “{activeItem.hookExtracted}”
                </p>
              </div>
            )}

            {activeItem.metricsSnapshot &&
              Object.values(activeItem.metricsSnapshot).some((v) => Number(v) > 0) && (
                <div
                  className="font-mono tabular-nums"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px 18px',
                    fontSize: 13,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {activeItem.metricsSnapshot.views ? (
                    <span>{formatCompactNumber(activeItem.metricsSnapshot.views)} views</span>
                  ) : null}
                  {activeItem.metricsSnapshot.likes ? (
                    <span>{formatCompactNumber(activeItem.metricsSnapshot.likes)} likes</span>
                  ) : null}
                  {activeItem.metricsSnapshot.comments ? (
                    <span>{formatCompactNumber(activeItem.metricsSnapshot.comments)} comments</span>
                  ) : null}
                  {activeItem.metricsSnapshot.saves ? (
                    <span>{formatCompactNumber(activeItem.metricsSnapshot.saves)} saves</span>
                  ) : null}
                  {activeItem.metricsSnapshot.shares ? (
                    <span>{formatCompactNumber(activeItem.metricsSnapshot.shares)} shares</span>
                  ) : null}
                </div>
              )}

            {activeItem.captionOrTranscript && (
              <div>
                <div className="ux-focal-stat__label" style={{ marginBottom: 6 }}>
                  Full Caption / Transcript
                </div>
                <p
                  style={{
                    fontSize: 13.5,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.65,
                    whiteSpace: 'pre-wrap',
                    padding: 14,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--atmo-recessed-bg, var(--bg-subtle))',
                    maxHeight: 220,
                    overflowY: 'auto',
                  }}
                >
                  {activeItem.captionOrTranscript}
                </p>
              </div>
            )}

            <label className="ui-field">
              <span className="ui-label">Format Pattern</span>
              <input
                className="ui-input"
                value={editFormatTag}
                onChange={(e) => setEditFormatTag(e.target.value)}
                placeholder="e.g., Green Screen Breakdown, Fast B-Roll"
              />
            </label>

            <label className="ui-field">
              <span className="ui-label">Why It Worked Notes</span>
              <textarea
                className="ui-textarea"
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Pacing, framing, pattern interrupt, visual payoff..."
              />
            </label>

            {activeItem.sourceUrl && (
              <div>
                <a
                  href={activeItem.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn ui-btn--outline ui-btn--xs"
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  Open Original Source
                </a>
              </div>
            )}
          </div>
        )}
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — ADD MANUALLY MODAL
         ============================================================ */}
      <NativeDialog
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Add Swipe Item Manually"
        subtitle="Capture a visual format or private reference directly into your vault."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={manualFormId}
              variant="primary"
              size="sm"
              loading={savingManual}
            >
              Save to Vault
            </Button>
          </>
        }
      >
        <form
          id={manualFormId}
          onSubmit={handleCreateManual}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Platform</span>
              <select
                className="ui-select"
                value={manualPlatform}
                onChange={(e) => setManualPlatform(e.target.value as SwipePlatform)}
              >
                <option value="instagram">Instagram</option>
                <option value="youtube">YouTube</option>
                <option value="tiktok">TikTok</option>
                <option value="x">X / Twitter</option>
                <option value="reddit">Reddit</option>
                <option value="web">Web</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Creator / Author</span>
              <input
                className="ui-input"
                value={manualAuthor}
                onChange={(e) => setManualAuthor(e.target.value)}
                placeholder="@handle"
              />
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Source URL</span>
            <input
              type="text"
              inputMode="url"
              className="ui-input"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="https://..."
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Title *</span>
            <input
              className="ui-input"
              required
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Short reference title"
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Opening Hook</span>
            <input
              className="ui-input"
              value={manualHook}
              onChange={(e) => setManualHook(e.target.value)}
              placeholder="First line spoken or displayed on screen"
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Caption / Transcript Snippet</span>
            <textarea
              className="ui-textarea"
              rows={3}
              value={manualCaption}
              onChange={(e) => setManualCaption(e.target.value)}
              placeholder="Paste caption, transcript, or beat breakdown..."
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Format Tag</span>
              <input
                className="ui-input"
                value={manualFormat}
                onChange={(e) => setManualFormat(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={manualPillar}
                onChange={(e) => setManualPillar(e.target.value)}
              >
                <option value="">Unassigned</option>
                {hub.brandDna.contentPillars.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Why It Worked Notes</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="What angle or pacing twist can we remix?"
            />
          </label>
        </form>
      </NativeDialog>
    </div>
  );
}
