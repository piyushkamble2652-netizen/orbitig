import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Library,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { DraftCard, DraftStage, HookCategory, HookLibraryItem } from '@shared/types';
import { api } from '@client/lib/api';
import type { BranchViewProps } from '@client/features/types';
import {
  Button,
  EmptyState,
  LayerTabs,
  NativeDialog,
} from '@client/components/ui/Primitives';

type SubTab = 'calendar' | 'library';
type Archetype = 'curiosity' | 'contrarian' | 'story' | 'list' | 'proof' | 'urgent';

const CATEGORY_FILTERS: Array<{ id: 'all' | HookCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'hook', label: 'Hooks' },
  { id: 'cta', label: 'CTAs' },
  { id: 'audio', label: 'Audio' },
  { id: 'format', label: 'Formats' },
];

const CATEGORY_STYLE: Record<
  HookCategory,
  { label: string; accent: string; bg: string; border: string; ink: string }
> = {
  hook: {
    label: 'Hook',
    accent: 'var(--accent-pink)',
    bg: 'var(--tone-viral-bg)',
    border: 'var(--tone-viral-border)',
    ink: 'var(--tone-viral-text)',
  },
  cta: {
    label: 'CTA',
    accent: 'var(--accent-sky)',
    bg: 'var(--tone-info-bg)',
    border: 'var(--tone-info-border)',
    ink: 'var(--tone-info-text)',
  },
  audio: {
    label: 'Audio',
    accent: 'var(--accent-violet)',
    bg: 'color-mix(in srgb, var(--accent-violet) 14%, transparent)',
    border: 'color-mix(in srgb, var(--accent-violet) 32%, transparent)',
    ink: 'var(--accent-violet)',
  },
  format: {
    label: 'Format',
    accent: 'var(--accent-amber)',
    bg: 'var(--tone-warning-bg)',
    border: 'var(--tone-warning-border)',
    ink: 'var(--tone-warning-text)',
  },
};

const ARCHETYPES: Array<{ id: 'all' | Archetype; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'curiosity', label: 'Curiosity' },
  { id: 'contrarian', label: 'Contrarian' },
  { id: 'story', label: 'Story' },
  { id: 'list', label: 'List' },
  { id: 'proof', label: 'Proof' },
  { id: 'urgent', label: 'Urgent' },
];

const STAGE_META: Record<DraftStage, { label: string; color: string }> = {
  idea: { label: 'Idea', color: 'var(--accent-amber)' },
  scripted: { label: 'Scripted', color: 'var(--accent-indigo)' },
  filming: { label: 'Filming', color: 'var(--accent-pink)' },
  editing: { label: 'Editing', color: 'var(--accent-violet)' },
  ready: { label: 'Ready', color: 'var(--accent-cyan)' },
  posted: { label: 'Posted', color: 'var(--accent-emerald)' },
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateLabel(iso: string | null | undefined): string {
  if (!iso) return 'Unscheduled';
  const dateOnly = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    const [y, m, d] = dateOnly.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function inferArchetype(item: HookLibraryItem): Archetype {
  const hay = `${item.notes} ${item.templateFormula} ${item.text}`.toLowerCase();
  const explicit = hay.match(
    /archetype:\s*(curiosity|contrarian|story|list|proof|urgent)/i
  );
  if (explicit) return explicit[1].toLowerCase() as Archetype;
  if (/\b(stop|wrong|unpopular|myth|don'?t|never|lie)\b/.test(hay)) return 'contrarian';
  if (/\b(\d+\s+(ways|steps|tips|mistakes|tools|things|hacks|rules)|top\s+\d+)\b/.test(hay))
    return 'list';
  if (/\b(how i|when i|month ago|story|journey|tried)\b/.test(hay)) return 'story';
  if (/\b(\d+x|\d+k|\d+%|proof|results|views|tested|case study)\b/.test(hay))
    return 'proof';
  if (/\b(before|now|today|immediately|202\d|right now|urgent)\b/.test(hay))
    return 'urgent';
  return 'curiosity';
}

export function CalendarHooksView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [activeTab, setActiveTab] = useState<SubTab>('calendar');
  const [drafts, setDrafts] = useState<DraftCard[]>([]);
  const [hooks, setHooks] = useState<HookLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Calendar month navigation
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  // Layer 3 — Reschedule Existing Draft Dialog
  const [editingDraft, setEditingDraft] = useState<DraftCard | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editStage, setEditStage] = useState<DraftStage>('ready');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Layer 3 — "+ Schedule Draft" Dialog (schedule existing OR create & schedule)
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'existing' | 'new'>('existing');
  const [selectedDraftId, setSelectedDraftId] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPillar, setQuickPillar] = useState(
    hub.brandDna.contentPillars[0]?.name ?? ''
  );
  const [quickDate, setQuickDate] = useState(todayKey);
  const [quickTime, setQuickTime] = useState('18:00');
  const [quickStage, setQuickStage] = useState<DraftStage>('ready');
  const [schedulingNew, setSchedulingNew] = useState(false);

  // Layer 2 — Winning Hooks Vault Filters
  const [categoryFilter, setCategoryFilter] = useState<'all' | HookCategory>('all');
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | Archetype>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedHookId, setHighlightedHookId] = useState<string | null>(null);

  // Layer 3 — "+ Save Hook" Dialog
  const [addHookOpen, setAddHookOpen] = useState(false);
  const [hookCategory, setHookCategory] = useState<HookCategory>('hook');
  const [hookArchetype, setHookArchetype] = useState<Archetype>('curiosity');
  const [hookText, setHookText] = useState('');
  const [hookFormula, setHookFormula] = useState('');
  const [hookPillar, setHookPillar] = useState(
    hub.brandDna.contentPillars[0]?.name ?? ''
  );
  const [hookTag, setHookTag] = useState<HookLibraryItem['performanceTag']>('tested');
  const [hookNotes, setHookNotes] = useState('');
  const [savingHook, setSavingHook] = useState(false);

  function openEditSchedule(draft: DraftCard, presetDate?: string) {
    setEditingDraft(draft);
    setEditDate(
      presetDate ?? (draft.scheduledDate ? draft.scheduledDate.slice(0, 10) : todayKey)
    );
    setEditTime(draft.scheduledTime ?? '18:00');
    setEditStage(draft.stage);
  }

  function openScheduleDraftModal(presetDate?: string) {
    const firstUnscheduled = drafts.find((d) => !d.scheduledDate);
    const defaultDraft = firstUnscheduled ?? drafts[0] ?? null;
    setQuickDate(presetDate ?? todayKey);
    setQuickTime('18:00');
    setQuickTitle('');
    setQuickPillar(hub.brandDna.contentPillars[0]?.name ?? '');
    if (defaultDraft) {
      setScheduleMode('existing');
      setSelectedDraftId(defaultDraft.id);
      setQuickStage(defaultDraft.stage);
    } else {
      setScheduleMode('new');
      setSelectedDraftId('');
      setQuickStage('idea');
    }
    setScheduleModalOpen(true);
  }

  async function loadAll() {
    setLoading(true);
    try {
      const [draftList, hookList] = await Promise.all([
        api.listDrafts(accountId),
        api.listHooks(accountId),
      ]);
      setDrafts(draftList);
      setHooks(hookList);
      if (selectedItemId) {
        const matchedDraft = draftList.find((d) => d.id === selectedItemId);
        if (matchedDraft) {
          setActiveTab('calendar');
          openEditSchedule(matchedDraft);
        } else {
          const matchedHook = hookList.find((h) => h.id === selectedItemId);
          if (matchedHook) {
            setActiveTab('library');
            setHighlightedHookId(matchedHook.id);
          }
        }
      }
    } catch (err) {
      onShowToast(
        'Could not load calendar & hooks vault',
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
    if (!selectedItemId) return;
    const matchedDraft = drafts.find((d) => d.id === selectedItemId);
    if (matchedDraft) {
      setActiveTab('calendar');
      openEditSchedule(matchedDraft);
      return;
    }
    const matchedHook = hooks.find((h) => h.id === selectedItemId);
    if (matchedHook) {
      setActiveTab('library');
      setHighlightedHookId(matchedHook.id);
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

  // Calendar grid (6 weeks = 42 cells, trimmed to 35 if 6th row is wholly outside month)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = firstOfMonth.getDay();
    const startDate = new Date(viewYear, viewMonth, 1 - startOffset);
    const cells: Array<{ date: Date; key: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + i
      );
      cells.push({
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === viewMonth,
      });
    }
    const lastRowInMonth = cells.slice(35).some((c) => c.inMonth);
    return lastRowInMonth ? cells : cells.slice(0, 35);
  }, [viewYear, viewMonth]);

  const draftsByDate = useMemo(() => {
    const map: Record<string, DraftCard[]> = {};
    for (const d of drafts) {
      if (!d.scheduledDate) continue;
      const key = d.scheduledDate.slice(0, 10);
      if (!map[key]) map[key] = [];
      map[key].push(d);
    }
    return map;
  }, [drafts]);

  const scheduledDraftsCount = useMemo(
    () => drafts.filter((d) => Boolean(d.scheduledDate)).length,
    [drafts]
  );

  const monthScheduledCount = useMemo(() => {
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return drafts.filter(
      (d) => d.scheduledDate && d.scheduledDate.slice(0, 10).startsWith(monthPrefix)
    ).length;
  }, [drafts, viewYear, viewMonth]);

  const unscheduledDrafts = useMemo(
    () => drafts.filter((d) => !d.scheduledDate),
    [drafts]
  );

  // Weekly posting cadence progress (current Sunday–Saturday week)
  const weeklyCadence = useMemo(() => {
    const now = new Date();
    const weekStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - now.getDay()
    );
    const weekEnd = new Date(
      weekStart.getFullYear(),
      weekStart.getMonth(),
      weekStart.getDate() + 6
    );
    const startKey = toDateKey(weekStart);
    const endKey = toDateKey(weekEnd);

    const countThisWeek = drafts.filter((d) => {
      if (!d.scheduledDate) return false;
      const key = d.scheduledDate.slice(0, 10);
      return key >= startKey && key <= endKey;
    }).length;

    const target = Math.max(1, hub.brandDna.postingCadenceTarget || 4);
    const pct = Math.min(100, Math.round((countThisWeek / target) * 100));
    const remaining = Math.max(0, target - countThisWeek);
    return { countThisWeek, target, pct, remaining };
  }, [drafts, hub.brandDna.postingCadenceTarget]);

  const monthTitle = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth]
  );

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
  }

  async function handleSaveSchedule(e?: React.FormEvent) {
    e?.preventDefault();
    if (!editingDraft) return;
    setSavingSchedule(true);
    try {
      const updated = await api.updateDraft(editingDraft.id, {
        scheduledDate: editDate || null,
        scheduledTime: editTime || null,
        stage: editStage,
      });
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setEditingDraft(null);
      await onRefreshHub();
      onShowToast(
        updated.scheduledDate ? 'Schedule updated' : 'Removed from calendar',
        'success'
      );
    } catch (err) {
      onShowToast(
        'Could not update schedule',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleUnscheduleEditing() {
    if (!editingDraft) return;
    setSavingSchedule(true);
    try {
      const updated = await api.updateDraft(editingDraft.id, {
        scheduledDate: null,
        scheduledTime: null,
      });
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setEditingDraft(null);
      await onRefreshHub();
      onShowToast('Moved to unscheduled drafts', 'info');
    } catch (err) {
      onShowToast(
        'Could not unschedule draft',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleSubmitScheduleDraft(e?: React.FormEvent) {
    e?.preventDefault();
    if (!quickDate) {
      onShowToast('Choose a publish date', 'warning');
      return;
    }
    setSchedulingNew(true);
    try {
      if (scheduleMode === 'existing') {
        if (!selectedDraftId) {
          onShowToast('Select a draft to schedule', 'warning');
          setSchedulingNew(false);
          return;
        }
        const updated = await api.updateDraft(selectedDraftId, {
          scheduledDate: quickDate,
          scheduledTime: quickTime || null,
          stage: quickStage,
        });
        setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        setScheduleModalOpen(false);
        await onRefreshHub();
        onShowToast(
          'Draft scheduled',
          'success',
          `${updated.title} set for ${formatDateLabel(quickDate)}.`
        );
      } else {
        if (!quickTitle.trim()) {
          onShowToast('Enter a Reel title', 'warning');
          setSchedulingNew(false);
          return;
        }
        const created = await api.createDraft(accountId, {
          title: quickTitle.trim(),
          pillarName: quickPillar || hub.brandDna.contentPillars[0]?.name || 'General',
          stage: quickStage,
          scheduledDate: quickDate,
          scheduledTime: quickTime || null,
          checklist: [
            { id: `chk-hook-${Date.now()}`, label: 'Record 2–3 opening hook takes', done: false },
            { id: `chk-broll-${Date.now()}`, label: 'Capture B-roll & visual cutaways', done: false },
            { id: `chk-cap-${Date.now()}`, label: 'Burn safe-zone captions & cover', done: false },
          ],
        });
        setDrafts((prev) => [created, ...prev]);
        setScheduleModalOpen(false);
        await onRefreshHub();
        onShowToast(
          'Draft created & scheduled',
          'success',
          `${created.title} set for ${formatDateLabel(quickDate)}.`
        );
      }
    } catch (err) {
      onShowToast(
        'Could not schedule draft',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSchedulingNew(false);
    }
  }

  // Filtered Hooks Vault
  const filteredHooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hooks.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (favoritesOnly && !item.isFavorite) return false;
      if (
        archetypeFilter !== 'all' &&
        (item.category !== 'hook' || inferArchetype(item) !== archetypeFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.text.toLowerCase().includes(q) ||
        item.templateFormula.toLowerCase().includes(q) ||
        item.pillarName.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [hooks, categoryFilter, favoritesOnly, archetypeFilter, searchQuery]);

  async function handleCopyHook(item: HookLibraryItem) {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1600);
      const updated = await api.updateHook(item.id, {
        usageCount: (item.usageCount || 0) + 1,
      });
      setHooks((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
      onShowToast('Copied to clipboard', 'success');
    } catch {
      onShowToast('Clipboard copy failed', 'warning');
    }
  }

  async function handleToggleFavorite(item: HookLibraryItem) {
    try {
      const updated = await api.updateHook(item.id, { isFavorite: !item.isFavorite });
      setHooks((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
    } catch (err) {
      onShowToast(
        'Could not update favorite',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handleDeleteHook(item: HookLibraryItem) {
    try {
      await api.deleteHook(item.id);
      setHooks((prev) => prev.filter((h) => h.id !== item.id));
      await onRefreshHub();
      onShowToast('Removed from Hooks Vault', 'info');
    } catch (err) {
      onShowToast(
        'Could not delete item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handleCreateHook(e?: React.FormEvent) {
    e?.preventDefault();
    if (!hookText.trim()) {
      onShowToast('Enter the hook, CTA, or audio text', 'warning');
      return;
    }
    setSavingHook(true);
    try {
      const isHookItem = hookCategory === 'hook';
      const combinedNotes = isHookItem
        ? hookNotes.trim()
          ? `Archetype: ${hookArchetype}\n${hookNotes.trim()}`
          : `Archetype: ${hookArchetype}`
        : hookNotes.trim();
      await api.createHook(accountId, {
        category: hookCategory,
        text: hookText.trim(),
        templateFormula:
          hookFormula.trim() || (isHookItem ? `${hookArchetype} template` : ''),
        pillarName: hookPillar || hub.brandDna.contentPillars[0]?.name || 'General',
        performanceTag: hookTag,
        notes: combinedNotes,
      });
      setAddHookOpen(false);
      setHookText('');
      setHookFormula('');
      setHookNotes('');
      await loadAll();
      await onRefreshHub();
      onShowToast('Saved to Winning Hooks Vault', 'success');
    } catch (err) {
      onShowToast(
        'Could not save hook item',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setSavingHook(false);
    }
  }

  // SVG Ring math for calm Weekly Cadence indicator
  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - weeklyCadence.pct / 100);
  const cadenceMet = weeklyCadence.countThisWeek >= weeklyCadence.target;

  return (
    <div className="ux-stack">
      {/* ============================================================
          LAYER 1 — 2-TAB LAYER SWITCHER + WEEKLY CADENCE RING HERO
         ============================================================ */}
      <section className="ux-hero" aria-label="Publishing cadence and workspace switcher">
        <div className="ux-hero__top">
          <LayerTabs<SubTab>
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Publishing Calendar and Winning Hooks Vault"
            options={[
              {
                id: 'calendar',
                label: 'Publishing Calendar',
                count: scheduledDraftsCount,
                icon: <CalendarDays size={14} aria-hidden="true" />,
              },
              {
                id: 'library',
                label: 'Winning Hooks Vault',
                count: hooks.length,
                icon: <Library size={14} aria-hidden="true" />,
              },
            ]}
          />

          <div className="ux-hero__actions">
            {activeTab === 'calendar' ? (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={14} aria-hidden="true" />}
                onClick={() => openScheduleDraftModal()}
              >
                Schedule Draft
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={14} aria-hidden="true" />}
                onClick={() => setAddHookOpen(true)}
              >
                Save Hook
              </Button>
            )}
          </div>
        </div>

        {/* Calm Weekly Cadence Ring + Concise Status */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            {/* Sculptural Radial Cadence Ring */}
            <div
              role="progressbar"
              aria-valuenow={weeklyCadence.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Weekly publishing cadence completion"
              style={{
                position: 'relative',
                width: 60,
                height: 60,
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <svg
                width="60"
                height="60"
                viewBox="0 0 60 60"
                style={{ transform: 'rotate(-90deg)' }}
                aria-hidden="true"
              >
                <circle
                  cx="30"
                  cy="30"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--border-default)"
                  strokeWidth="4.5"
                />
                <circle
                  cx="30"
                  cy="30"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    cadenceMet
                      ? 'var(--accent-emerald)'
                      : 'var(--branch-accent, var(--accent-primary))'
                  }
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  style={{
                    transition: 'stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </svg>
              <span
                className="font-mono tabular-nums"
                style={{
                  position: 'absolute',
                  fontSize: 12,
                  fontWeight: 700,
                  color: cadenceMet ? 'var(--tone-success-text)' : 'var(--text-primary)',
                }}
              >
                {weeklyCadence.pct}%
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span
                className="ux-kicker"
                style={{ color: cadenceMet ? 'var(--tone-success-text)' : undefined }}
              >
                <Sparkles size={11} aria-hidden="true" />
                {cadenceMet ? 'WEEKLY RHYTHM ON TRACK' : 'WEEKLY PUBLISHING CADENCE'}
              </span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span
                  className="ux-sub-numeral tabular-nums"
                  style={{ fontSize: 'clamp(28px, 3vw, 36px)' }}
                >
                  {weeklyCadence.countThisWeek}{' '}
                  <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                    / {weeklyCadence.target}
                  </span>
                </span>
                <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  Reels scheduled this week
                </span>
              </div>
            </div>
          </div>

          {/* Quiet cadence status & unscheduled summary */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 4,
              textAlign: 'right',
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {cadenceMet
                ? 'Weekly cadence target met — queue is healthy.'
                : `${weeklyCadence.remaining} more ${
                    weeklyCadence.remaining === 1 ? 'Reel' : 'Reels'
                  } to hit your weekly rhythm`}
            </span>
            <span className="font-mono tabular-nums ux-meta-quiet">
              {unscheduledDrafts.length}{' '}
              {unscheduledDrafts.length === 1 ? 'draft' : 'drafts'} waiting for a date
            </span>
          </div>
        </div>
      </section>

      {/* ============================================================
          LAYER 2A — PUBLISHING CALENDAR
         ============================================================ */}
      {activeTab === 'calendar' && (
        <section className="ux-section" aria-label="Monthly publishing calendar">
          <div className="ux-card" style={{ gap: 20 }}>
            {/* Month Header & Controls */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 22,
                    fontWeight: 700,
                    letterSpacing: '-0.025em',
                  }}
                >
                  {monthTitle}
                </h2>
                <span className="ux-meta-quiet font-mono tabular-nums">
                  {monthScheduledCount}{' '}
                  {monthScheduledCount === 1 ? 'Reel' : 'Reels'} scheduled
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Button
                  variant="ghost"
                  size="xs"
                  rightIcon={<ArrowUpRight size={13} aria-hidden="true" />}
                  onClick={() => onNavigateBranch('drafts')}
                >
                  Drafts Pipeline
                </Button>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 3,
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-default)',
                  }}
                >
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={goPrevMonth}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" size="xs" onClick={goToday}>
                    Today
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={goNextMonth}
                    aria-label="Next month"
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Quiet Pillar Color Legend */}
            {hub.brandDna.contentPillars.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                {hub.brandDna.contentPillars.map((pillar) => (
                  <span
                    key={pillar.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11.5,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: pillar.color,
                      }}
                    />
                    {pillar.name}
                  </span>
                ))}
              </div>
            )}

            {/* Spacious Monthly Calendar Grid */}
            {loading ? (
              <div
                style={{
                  padding: '44px 20px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                Loading publishing calendar…
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, minmax(112px, 1fr))',
                    gap: 8,
                    minWidth: 790,
                  }}
                >
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="font-mono"
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.12em',
                        color: 'var(--text-muted)',
                        padding: '2px 8px 6px',
                      }}
                    >
                      {wd}
                    </div>
                  ))}

                  {calendarCells.map((cell) => {
                    const items = draftsByDate[cell.key] ?? [];
                    const isToday = cell.key === todayKey;
                    const visibleItems = items.slice(0, 3);
                    const overflowCount = Math.max(0, items.length - visibleItems.length);

                    return (
                      <div
                        key={cell.key}
                        style={{
                          minHeight: 114,
                          padding: 10,
                          borderRadius: 'var(--radius-md)',
                          background: isToday
                            ? 'color-mix(in srgb, var(--branch-accent, var(--accent-primary)) 10%, var(--bg-elevated))'
                            : cell.inMonth
                              ? 'var(--bg-subtle)'
                              : 'transparent',
                          border: `1px solid ${
                            isToday
                              ? 'color-mix(in srgb, var(--branch-accent, var(--accent-primary)) 52%, transparent)'
                              : 'var(--border-subtle)'
                          }`,
                          opacity: cell.inMonth ? 1 : 0.36,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          transition: 'border-color 150ms ease',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                          }}
                        >
                          <span
                            className="font-mono tabular-nums"
                            style={{
                              fontSize: 12,
                              fontWeight: isToday ? 700 : 500,
                              color: isToday
                                ? 'var(--branch-accent-ink, var(--branch-accent, var(--accent-primary)))'
                                : 'var(--text-secondary)',
                            }}
                          >
                            {cell.date.getDate()}
                          </span>

                          {cell.inMonth && (
                            <button
                              type="button"
                              onClick={() => openScheduleDraftModal(cell.key)}
                              aria-label={`Schedule draft on ${formatDateLabel(cell.key)}`}
                              title={`Schedule on ${formatDateLabel(cell.key)}`}
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 'var(--radius-full)',
                                border: 0,
                                background: 'transparent',
                                color: 'var(--text-muted)',
                                display: 'grid',
                                placeItems: 'center',
                                cursor: 'pointer',
                                opacity: 0.65,
                              }}
                            >
                              <Plus size={11} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        {/* Colored Pillar Dots + Crisp Short Title Chips */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {visibleItems.map((draft) => {
                            const stageInfo = STAGE_META[draft.stage] ?? STAGE_META.idea;
                            const dotColor = resolvePillarColor(
                              draft.pillarName,
                              stageInfo.color
                            );
                            return (
                              <button
                                key={draft.id}
                                type="button"
                                onClick={() => openEditSchedule(draft)}
                                title={`${draft.title} · ${stageInfo.label}${
                                  draft.scheduledTime ? ` at ${draft.scheduledTime}` : ''
                                }`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  width: '100%',
                                  textAlign: 'left',
                                  border: '1px solid var(--border-default)',
                                  background: 'var(--bg-elevated)',
                                  borderRadius: 'var(--radius-xs)',
                                  padding: '5px 7px',
                                  cursor: 'pointer',
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: 'var(--text-primary)',
                                  minWidth: 0,
                                  transition: 'border-color 140ms ease, transform 140ms ease',
                                }}
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    width: 6.5,
                                    height: 6.5,
                                    borderRadius: '50%',
                                    background: dotColor,
                                    flexShrink: 0,
                                  }}
                                />
                                <span
                                  style={{
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {draft.title}
                                </span>
                              </button>
                            );
                          })}

                          {overflowCount > 0 && (
                            <span
                              className="font-mono tabular-nums"
                              style={{
                                fontSize: 10.5,
                                color: 'var(--text-muted)',
                                paddingLeft: 4,
                              }}
                            >
                              +{overflowCount} more
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Unscheduled Drafts Tray (only shown when drafts await dates) */}
          {unscheduledDrafts.length > 0 && (
            <div
              style={{
                padding: '18px 22px',
                borderRadius: 'var(--radius-xl)',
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
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <span className="ux-kicker ux-kicker--muted">
                  UNSCHEDULED DRAFTS · CLICK TO ASSIGN A DATE
                </span>
                <span className="font-mono tabular-nums ux-meta-quiet">
                  {unscheduledDrafts.length} waiting
                </span>
              </div>

              <div className="ux-chip-row">
                {unscheduledDrafts.map((draft) => {
                  const stageInfo = STAGE_META[draft.stage] ?? STAGE_META.idea;
                  const dotColor = resolvePillarColor(draft.pillarName, stageInfo.color);
                  return (
                    <button
                      key={draft.id}
                      type="button"
                      className="ux-chip"
                      onClick={() => openEditSchedule(draft, todayKey)}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: dotColor,
                        }}
                      />
                      <span>{draft.title}</span>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                        {stageInfo.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          LAYER 2B — WINNING HOOKS VAULT
         ============================================================ */}
      {activeTab === 'library' && (
        <section className="ux-section" aria-label="Winning hooks vault">
          {/* Clean Filter Bar + Search Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ux-layer-bar">
              <div className="ux-chip-row" role="group" aria-label="Filter by category">
                {CATEGORY_FILTERS.map((cat) => {
                  const active = categoryFilter === cat.id;
                  const count =
                    cat.id === 'all'
                      ? hooks.length
                      : hooks.filter((h) => h.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`ux-chip ${active ? 'ux-chip--active' : ''}`}
                      onClick={() => {
                        setCategoryFilter(cat.id);
                        if (cat.id !== 'all' && cat.id !== 'hook') {
                          setArchetypeFilter('all');
                        }
                      }}
                    >
                      <span>{cat.label}</span>
                      <span className="font-mono tabular-nums" style={{ opacity: 0.7 }}>
                        {count}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  className={`ux-chip ${favoritesOnly ? 'ux-chip--active' : ''}`}
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  aria-pressed={favoritesOnly}
                >
                  <Star
                    size={12}
                    aria-hidden="true"
                    style={{
                      color: favoritesOnly ? 'var(--accent-amber)' : 'currentColor',
                      fill: favoritesOnly ? 'var(--accent-amber)' : 'none',
                    }}
                  />
                  <span>Favorites</span>
                </button>
              </div>

              {/* Search Input */}
              <div style={{ position: 'relative', minWidth: 250, flex: '0 1 300px' }}>
                <Search
                  size={14}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  className="ui-input"
                  style={{
                    paddingLeft: 34,
                    paddingRight: searchQuery ? 30 : 12,
                    height: 34,
                    borderRadius: 'var(--radius-full)',
                    fontSize: 13,
                  }}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search hooks, CTAs, audio..."
                  aria-label="Search winning hooks vault"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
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
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Quiet Archetype Refinement Strip (when browsing All or Hooks) */}
            {(categoryFilter === 'all' || categoryFilter === 'hook') && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    fontSize: 10,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    marginRight: 4,
                  }}
                >
                  Archetype
                </span>
                {ARCHETYPES.map((arch) => {
                  const active = archetypeFilter === arch.id;
                  return (
                    <button
                      key={arch.id}
                      type="button"
                      onClick={() => setArchetypeFilter(arch.id)}
                      style={{
                        border: 0,
                        background: active ? 'var(--bg-active)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                        borderRadius: 'var(--radius-full)',
                        padding: '3px 10px',
                        fontSize: 11.5,
                        fontWeight: active ? 600 : 500,
                        cursor: 'pointer',
                        transition: 'background 140ms ease, color 140ms ease',
                      }}
                    >
                      {arch.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Spacious 2-Column Editorial Hooks Grid */}
          {loading ? (
            <div
              style={{
                padding: '44px 20px',
                textAlign: 'center',
                color: 'var(--text-muted)',
              }}
            >
              Loading Winning Hooks Vault…
            </div>
          ) : filteredHooks.length === 0 ? (
            <EmptyState
              icon={<Library size={22} aria-hidden="true" />}
              title="No matching items in your Hooks Vault"
              description="Save standout opening hooks, retention CTAs, audio cues, or repeatable formats so your best lines are always one click away."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus size={14} aria-hidden="true" />}
                  onClick={() => setAddHookOpen(true)}
                >
                  Save Hook
                </Button>
              }
            />
          ) : (
            <div className="ux-grid-2">
              {filteredHooks.map((item) => {
                const catStyle = CATEGORY_STYLE[item.category] ?? CATEGORY_STYLE.hook;
                const isHook = item.category === 'hook';
                const archetype = isHook ? inferArchetype(item) : null;
                const metaParts: string[] = [];
                if (archetype) metaParts.push(archetype);
                if (item.performanceTag === 'viral') metaParts.push('Viral');
                const isCopied = copiedId === item.id;
                const isHighlighted = highlightedHookId === item.id;
                const pillarColor = resolvePillarColor(item.pillarName, catStyle.accent);
                const hasCustomFormula =
                  Boolean(item.templateFormula?.trim()) &&
                  !(
                    archetype &&
                    item.templateFormula.trim().toLowerCase() === `${archetype} template`
                  );

                return (
                  <article
                    key={item.id}
                    className={`ux-card ${isHighlighted ? 'ux-card--accent' : ''}`}
                    style={
                      {
                        '--card-accent': catStyle.accent,
                        padding: '22px 24px 18px',
                        gap: 16,
                      } as React.CSSProperties
                    }
                  >
                    {/* Top Bar: Semantic Category Pill + Quiet Tag + Star & Delete */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className="ui-badge ui-badge--sm"
                          style={{
                            background: catStyle.bg,
                            borderColor: catStyle.border,
                            color: catStyle.ink,
                          }}
                        >
                          <span
                            className="ui-badge__dot"
                            aria-hidden="true"
                            style={{ background: catStyle.accent }}
                          />
                          {catStyle.label}
                        </span>
                        {metaParts.length > 0 && (
                          <span
                            className="font-mono"
                            style={{
                              fontSize: 10.5,
                              textTransform: 'uppercase',
                              letterSpacing: '0.1em',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {metaParts.join(' · ')}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void handleToggleFavorite(item)}
                          aria-label={
                            item.isFavorite ? 'Remove from favorites' : 'Save to favorites'
                          }
                        >
                          <Star
                            size={15}
                            aria-hidden="true"
                            style={{
                              color: item.isFavorite
                                ? 'var(--accent-amber)'
                                : 'var(--text-muted)',
                              fill: item.isFavorite ? 'var(--accent-amber)' : 'none',
                            }}
                          />
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void handleDeleteHook(item)}
                          aria-label="Delete hook item"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {/* Hero Hook Line in Large Italic Editorial Serif (19px–21px) */}
                    <blockquote
                      className="ux-quote--card"
                      style={{
                        margin: 0,
                        fontSize: 'clamp(19px, 1.8vw, 21px)',
                        lineHeight: 1.4,
                      }}
                    >
                      “{item.text}”
                    </blockquote>

                    {/* Quiet Reusable Formula Line */}
                    {hasCustomFormula && (
                      <div
                        className="font-mono"
                        style={{
                          fontSize: 11.5,
                          lineHeight: 1.5,
                          color: 'var(--text-secondary)',
                          paddingLeft: 12,
                          borderLeft: `2px solid color-mix(in srgb, ${catStyle.accent} 48%, transparent)`,
                        }}
                      >
                        {item.templateFormula}
                      </div>
                    )}

                    {/* Calm Card Footer: Pillar + Usage Count + 1-Click Copy */}
                    <div className="ux-card__footer">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: pillarColor,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          className="font-mono tabular-nums"
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.pillarName || 'General'} · Used {item.usageCount}x
                        </span>
                      </div>

                      <Button
                        variant={isCopied ? 'primary' : 'secondary'}
                        size="xs"
                        leftIcon={
                          isCopied ? (
                            <Check size={12} aria-hidden="true" />
                          ) : (
                            <Copy size={12} aria-hidden="true" />
                          )
                        }
                        onClick={() => void handleCopyHook(item)}
                      >
                        {isCopied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          LAYER 3 — RESCHEDULE / JUMP TO DRAFTS MODAL (NativeDialog)
         ============================================================ */}
      <NativeDialog
        open={Boolean(editingDraft)}
        onClose={() => setEditingDraft(null)}
        title={editingDraft?.title || 'Schedule Reel'}
        subtitle={
          editingDraft
            ? `${editingDraft.pillarName || 'General'} · Currently ${formatDateLabel(
                editingDraft.scheduledDate
              )}`
            : undefined
        }
        size="sm"
        footer={
          editingDraft && (
            <div
              style={{
                display: 'flex',
                width: '100%',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight size={13} aria-hidden="true" />}
                onClick={() => {
                  const id = editingDraft.id;
                  setEditingDraft(null);
                  onNavigateBranch('drafts', id);
                }}
              >
                Open in Drafts
              </Button>
              <div style={{ display: 'flex', gap: 8 }}>
                {editingDraft.scheduledDate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={savingSchedule}
                    onClick={() => void handleUnscheduleEditing()}
                  >
                    Unschedule
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingSchedule}
                  onClick={() => void handleSaveSchedule()}
                >
                  Save Schedule
                </Button>
              </div>
            </div>
          )
        }
      >
        {editingDraft && (
          <form
            onSubmit={handleSaveSchedule}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            {editingDraft.hookPreview && (
              <p
                className="ux-quote"
                style={{
                  fontSize: 16.5,
                  color: 'var(--text-secondary)',
                  paddingLeft: 12,
                  borderLeft: '2px solid var(--border-strong)',
                }}
              >
                “{editingDraft.hookPreview}”
              </p>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="ui-field">
                <span className="ui-label">Publish Date</span>
                <input
                  type="date"
                  className="ui-input tabular-nums"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Publish Time</span>
                <input
                  type="time"
                  className="ui-input tabular-nums"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                />
              </label>
            </div>

            <label className="ui-field">
              <span className="ui-label">Production Stage</span>
              <select
                className="ui-select"
                value={editStage}
                onChange={(e) => setEditStage(e.target.value as DraftStage)}
              >
                {(Object.keys(STAGE_META) as DraftStage[]).map((stageKey) => (
                  <option key={stageKey} value={stageKey}>
                    {STAGE_META[stageKey].label}
                  </option>
                ))}
              </select>
            </label>
          </form>
        )}
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — "+ SCHEDULE DRAFT" MODAL (NativeDialog)
         ============================================================ */}
      <NativeDialog
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule a Reel"
        subtitle="Place an existing draft on your publishing calendar or create a new dated slot."
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setScheduleModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={schedulingNew}
              onClick={() => void handleSubmitScheduleDraft()}
            >
              {scheduleMode === 'existing' ? 'Schedule Draft' : 'Create & Schedule'}
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleSubmitScheduleDraft}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {drafts.length > 0 && (
            <div className="ux-chip-row" role="tablist" aria-label="Schedule mode">
              <button
                type="button"
                role="tab"
                aria-selected={scheduleMode === 'existing'}
                className={`ux-chip ${
                  scheduleMode === 'existing' ? 'ux-chip--active' : ''
                }`}
                onClick={() => setScheduleMode('existing')}
              >
                Existing Draft ({drafts.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scheduleMode === 'new'}
                className={`ux-chip ${scheduleMode === 'new' ? 'ux-chip--active' : ''}`}
                onClick={() => setScheduleMode('new')}
              >
                New Draft Slot
              </button>
            </div>
          )}

          {scheduleMode === 'existing' && drafts.length > 0 ? (
            <label className="ui-field">
              <span className="ui-label">Select Draft</span>
              <select
                className="ui-select"
                value={selectedDraftId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedDraftId(nextId);
                  const found = drafts.find((d) => d.id === nextId);
                  if (found) setQuickStage(found.stage);
                }}
              >
                {unscheduledDrafts.length > 0 && (
                  <optgroup label="Unscheduled Drafts">
                    {unscheduledDrafts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({STAGE_META[d.stage].label})
                      </option>
                    ))}
                  </optgroup>
                )}
                {drafts.filter((d) => Boolean(d.scheduledDate)).length > 0 && (
                  <optgroup label="Already Scheduled">
                    {drafts
                      .filter((d) => Boolean(d.scheduledDate))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title} — {formatDateLabel(d.scheduledDate)}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </label>
          ) : (
            <>
              <label className="ui-field">
                <span className="ui-label">Reel Title *</span>
                <input
                  className="ui-input"
                  required
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g., 3 Lighting Fixes for Crisp Reels"
                />
              </label>
              <label className="ui-field">
                <span className="ui-label">Content Pillar</span>
                <select
                  className="ui-select"
                  value={quickPillar}
                  onChange={(e) => setQuickPillar(e.target.value)}
                >
                  <option value="">General</option>
                  {hub.brandDna.contentPillars.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Publish Date *</span>
              <input
                type="date"
                required
                className="ui-input tabular-nums"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
              />
            </label>
            <label className="ui-field">
              <span className="ui-label">Publish Time</span>
              <input
                type="time"
                className="ui-input tabular-nums"
                value={quickTime}
                onChange={(e) => setQuickTime(e.target.value)}
              />
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Production Stage</span>
            <select
              className="ui-select"
              value={quickStage}
              onChange={(e) => setQuickStage(e.target.value as DraftStage)}
            >
              {(Object.keys(STAGE_META) as DraftStage[]).map((stageKey) => (
                <option key={stageKey} value={stageKey}>
                  {STAGE_META[stageKey].label}
                </option>
              ))}
            </select>
          </label>
        </form>
      </NativeDialog>

      {/* ============================================================
          LAYER 3 — "+ SAVE HOOK" MODAL (NativeDialog)
         ============================================================ */}
      <NativeDialog
        open={addHookOpen}
        onClose={() => setAddHookOpen(false)}
        title="Save to Winning Hooks Vault"
        subtitle="Capture repeatable opening hooks, CTAs, audio cues, and Reel formats."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAddHookOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={savingHook}
              onClick={() => void handleCreateHook()}
            >
              Save Hook
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleCreateHook}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: hookCategory === 'hook' ? '1fr 1fr' : '1fr',
              gap: 10,
            }}
          >
            <label className="ui-field">
              <span className="ui-label">Category</span>
              <select
                className="ui-select"
                value={hookCategory}
                onChange={(e) => setHookCategory(e.target.value as HookCategory)}
              >
                <option value="hook">Hook</option>
                <option value="cta">CTA</option>
                <option value="audio">Audio</option>
                <option value="format">Format</option>
              </select>
            </label>
            {hookCategory === 'hook' && (
              <label className="ui-field">
                <span className="ui-label">Archetype</span>
                <select
                  className="ui-select"
                  value={hookArchetype}
                  onChange={(e) => setHookArchetype(e.target.value as Archetype)}
                >
                  <option value="curiosity">Curiosity</option>
                  <option value="contrarian">Contrarian</option>
                  <option value="story">Story</option>
                  <option value="list">List</option>
                  <option value="proof">Proof</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            )}
          </div>

          <label className="ui-field">
            <span className="ui-label">Hook / CTA / Audio Line *</span>
            <textarea
              className="ui-textarea"
              rows={2}
              required
              autoFocus
              value={hookText}
              onChange={(e) => setHookText(e.target.value)}
              placeholder="e.g., Most creators lose 60% of viewers before second 3 because of this..."
            />
          </label>

          <label className="ui-field">
            <span className="ui-label">Reusable Template Formula</span>
            <input
              className="ui-input"
              value={hookFormula}
              onChange={(e) => setHookFormula(e.target.value)}
              placeholder="Most [audience] lose [metric] because of [mistake]..."
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={hookPillar}
                onChange={(e) => setHookPillar(e.target.value)}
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
              <span className="ui-label">Performance Tag</span>
              <select
                className="ui-select"
                value={hookTag}
                onChange={(e) =>
                  setHookTag(e.target.value as HookLibraryItem['performanceTag'])
                }
              >
                <option value="viral">Viral</option>
                <option value="high-save">High Save</option>
                <option value="high-share">High Share</option>
                <option value="tested">Tested</option>
                <option value="experimental">Experimental</option>
              </select>
            </label>
          </div>

          <label className="ui-field">
            <span className="ui-label">Notes (optional)</span>
            <textarea
              className="ui-textarea"
              rows={2}
              value={hookNotes}
              onChange={(e) => setHookNotes(e.target.value)}
              placeholder="Best pacing, camera framing, or pairing tips..."
            />
          </label>
        </form>
      </NativeDialog>
    </div>
  );
}
