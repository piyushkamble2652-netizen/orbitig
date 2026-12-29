import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Clapperboard,
  Clock,
  Film,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { HookCategory, HookLibraryItem, ScriptDoc, ScriptStatus } from '@shared/types';
import { api } from '@client/lib/api';
import { estimateSpokenDurationSec } from '@client/lib/format';
import type { BranchViewProps } from '@client/features/types';
import {
  Badge,
  Button,
  EmptyState,
  NativeDialog,
  type BadgeTone,
} from '@client/components/ui/Primitives';

type HelperTab = 'production' | 'hooks' | 'dna';

function getPacingBadge(sec: number): { label: string; tone: BadgeTone } {
  if (sec <= 0) return { label: 'Empty', tone: 'neutral' };
  if (sec < 22) return { label: 'Punchy Short', tone: 'info' };
  if (sec <= 55) return { label: 'Sweet Spot', tone: 'success' };
  if (sec <= 80) return { label: 'Deep Dive', tone: 'warning' };
  return { label: 'Trim for Pace', tone: 'danger' };
}

function getStatusDotColor(status: ScriptStatus): string {
  switch (status) {
    case 'promoted':
      return 'var(--accent-emerald)';
    case 'approved':
      return 'var(--accent-sky)';
    case 'review':
      return 'var(--accent-amber)';
    default:
      return 'var(--text-muted)';
  }
}

export function ScriptStudioView({
  accountId,
  hub,
  onRefreshHub,
  onNavigateBranch,
  onShowToast,
  selectedItemId,
}: BranchViewProps) {
  const [scripts, setScripts] = useState<ScriptDoc[]>([]);
  const [hooks, setHooks] = useState<HookLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeId, setActiveId] = useState<string | null>(selectedItemId ?? null);
  const [editor, setEditor] = useState<ScriptDoc | null>(null);
  const [dirty, setDirty] = useState(false);

  // Layer 2 — Single-focus right helper drawer (defaults collapsed for distraction-free writing)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helperTab, setHelperTab] = useState<HelperTab>('production');
  const [hookCategoryFilter, setHookCategoryFilter] = useState<'all' | HookCategory>('all');
  const titleRef = useRef<HTMLTextAreaElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [tightening, setTightening] = useState(false);
  const [promoting, setPromoting] = useState(false);

  // Layer 3 — AI Draft Script dialog
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTitle, setAiTitle] = useState('');
  const [aiHook, setAiHook] = useState('');
  const [aiPillar, setAiPillar] = useState(hub.brandDna.contentPillars[0]?.name ?? '');
  const [aiDuration, setAiDuration] = useState(40);
  const [generating, setGenerating] = useState(false);

  async function loadAll(preferId?: string | null) {
    setLoading(true);
    try {
      const [scriptList, hookList] = await Promise.all([
        api.listScripts(accountId),
        api.listHooks(accountId),
      ]);
      setScripts(scriptList);
      setHooks(hookList);

      const targetId = preferId ?? selectedItemId ?? activeId;
      const found =
        (targetId ? scriptList.find((s) => s.id === targetId) : null) ??
        scriptList[0] ??
        null;
      setActiveId(found?.id ?? null);
      setEditor(found ? { ...found } : null);
      setDirty(false);
    } catch (err) {
      onShowToast(
        'Could not load scripts',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll(selectedItemId ?? null);
  }, [accountId]);

  useEffect(() => {
    if (selectedItemId && scripts.length > 0) {
      const found = scripts.find((s) => s.id === selectedItemId);
      if (found) {
        setActiveId(found.id);
        setEditor({ ...found });
        setDirty(false);
      }
    }
  }, [selectedItemId, scripts]);

  const syncTitleHeight = useCallback(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useLayoutEffect(() => {
    syncTitleHeight();
  }, [editor?.id, editor?.title, drawerOpen, syncTitleHeight]);

  useEffect(() => {
    const el = titleRef.current;
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) syncTitleHeight();
      });
    }
    if (!el || typeof ResizeObserver === 'undefined') {
      return () => {
        cancelled = true;
      };
    }
    const ro = new ResizeObserver(() => {
      syncTitleHeight();
    });
    ro.observe(el);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [editor?.id, syncTitleHeight]);

  const spokenStats = useMemo(() => {
    if (!editor) {
      return { words: 0, seconds: 0, hookWords: 0, hookSeconds: 0, bodyWords: 0, bodySeconds: 0 };
    }
    const hookTrim = editor.hook0to3s.trim();
    const bodyTrim = editor.retentionBody.trim();
    const ctaTrim = editor.cta.trim();
    const combined = `${hookTrim} ${bodyTrim} ${ctaTrim}`.trim();

    const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
    const hookWords = hookTrim ? hookTrim.split(/\s+/).filter(Boolean).length : 0;
    const bodyWords = bodyTrim ? bodyTrim.split(/\s+/).filter(Boolean).length : 0;

    return {
      words,
      seconds: estimateSpokenDurationSec(combined, 150),
      hookWords,
      hookSeconds: estimateSpokenDurationSec(hookTrim, 150),
      bodyWords,
      bodySeconds: estimateSpokenDurationSec(bodyTrim, 150),
    };
  }, [editor?.hook0to3s, editor?.retentionBody, editor?.cta]);

  const pacing = getPacingBadge(spokenStats.seconds);

  const filteredHooks = useMemo(() => {
    if (hookCategoryFilter === 'all') return hooks;
    return hooks.filter((h) => h.category === hookCategoryFilter);
  }, [hooks, hookCategoryFilter]);

  const productionCueCount = useMemo(() => {
    if (!editor) return 0;
    let count = 0;
    if (editor.visualBrollNotes.trim()) count += 1;
    if (editor.onScreenText.trim()) count += 1;
    if (editor.audioIdea.trim()) count += 1;
    if (editor.captionDraft.trim()) count += 1;
    return count;
  }, [editor]);

  function selectScript(script: ScriptDoc) {
    setActiveId(script.id);
    setEditor({ ...script });
    setDirty(false);
  }

  function patchEditor<K extends keyof ScriptDoc>(key: K, value: ScriptDoc[K]) {
    setEditor((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  }

  const saveActiveScript = useCallback(
    async (silent = false): Promise<boolean> => {
      if (!editor) return false;
      setSaving(true);
      try {
        const saved = await api.updateScript(editor.id, {
          title: editor.title.trim() || 'Untitled Script',
          pillarName: editor.pillarName,
          hook0to3s: editor.hook0to3s,
          retentionBody: editor.retentionBody,
          visualBrollNotes: editor.visualBrollNotes,
          onScreenText: editor.onScreenText,
          cta: editor.cta,
          captionDraft: editor.captionDraft,
          hashtags: editor.hashtags,
          audioIdea: editor.audioIdea,
          estimatedDurationSec: spokenStats.seconds || editor.estimatedDurationSec,
          status: editor.status,
        });
        setScripts((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
        setEditor(saved);
        setDirty(false);
        await onRefreshHub();
        if (!silent) {
          onShowToast('Script saved', 'success');
        }
        return true;
      } catch (err) {
        onShowToast(
          'Could not save script',
          'error',
          err instanceof Error ? err.message : 'Unexpected error'
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [editor, spokenStats.seconds, onRefreshHub, onShowToast]
  );

  // Writer shortcut: Ctrl+S / Cmd+S saves immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (!editor) return;
        e.preventDefault();
        void saveActiveScript(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor, saveActiveScript]);

  async function handleNewScript() {
    try {
      const created = await api.createScript(accountId, {
        title: 'Untitled Reel Script',
        pillarName: hub.brandDna.contentPillars[0]?.name ?? 'General',
        hook0to3s: '',
        retentionBody: '',
        visualBrollNotes: '',
        onScreenText: '',
        cta: 'Save this for your next shoot and follow for more.',
        captionDraft: '',
        hashtags: hub.brandDna.topHashtags.slice(0, 5),
        audioIdea: '',
        estimatedDurationSec: 35,
        status: 'draft',
      });
      await loadAll(created.id);
      await onRefreshHub();
      onShowToast('New script created', 'success');
    } catch (err) {
      onShowToast(
        'Could not create script',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handleGenerateScript(e: React.FormEvent) {
    e.preventDefault();
    if (!aiTitle.trim()) {
      onShowToast('Enter a topic or title for the script', 'warning');
      return;
    }
    setGenerating(true);
    try {
      const created = await api.generateScript(accountId, {
        title: aiTitle.trim(),
        hook: aiHook.trim() || undefined,
        pillarName: aiPillar || undefined,
        durationSec: aiDuration,
        action: 'generate',
      });
      setAiOpen(false);
      setAiTitle('');
      setAiHook('');
      await loadAll(created.id);
      await onRefreshHub();
      onShowToast(
        'AI Script drafted',
        'success',
        `Tailored to ${hub.brandDna.toneOfVoice || 'your Brand DNA'}.`
      );
    } catch (err) {
      onShowToast(
        'Script generation failed',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleTightenHook() {
    if (!editor) return;
    setTightening(true);
    try {
      const tightened = await api.generateScript(accountId, {
        action: 'tighten_hook',
        existingScriptId: editor.id,
        title: editor.title,
        hook: editor.hook0to3s,
        pillarName: editor.pillarName,
      });
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              hook0to3s: tightened.hook0to3s || prev.hook0to3s,
            }
          : prev
      );
      setScripts((prev) => prev.map((s) => (s.id === tightened.id ? tightened : s)));
      setDirty(false);
      onShowToast('Hook tightened for 0–3s retention', 'success');
    } catch (err) {
      onShowToast(
        'Hook tightening failed',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setTightening(false);
    }
  }

  async function handleDeleteActive() {
    if (!editor) return;
    try {
      await api.deleteScript(editor.id);
      const remaining = scripts.filter((s) => s.id !== editor.id);
      setScripts(remaining);
      const next = remaining[0] ?? null;
      setActiveId(next?.id ?? null);
      setEditor(next ? { ...next } : null);
      setDirty(false);
      await onRefreshHub();
      onShowToast('Script deleted', 'info');
    } catch (err) {
      onShowToast(
        'Could not delete script',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    }
  }

  async function handlePromoteToDrafts() {
    if (!editor) return;
    setPromoting(true);
    try {
      if (dirty) {
        const ok = await saveActiveScript(true);
        if (!ok) return;
      }
      const draft = await api.promoteScriptToDraft(editor.id);
      await onRefreshHub();
      onShowToast(
        'Sent to Drafts Pipeline',
        'success',
        `Opening "${draft.title}" in the Production Kanban.`
      );
      onNavigateBranch('drafts', draft.id);
    } catch (err) {
      onShowToast(
        'Could not send script to Drafts',
        'error',
        err instanceof Error ? err.message : 'Unexpected error'
      );
    } finally {
      setPromoting(false);
    }
  }

  function insertFromLibrary(item: HookLibraryItem) {
    if (!editor) return;
    if (item.category === 'hook') {
      patchEditor('hook0to3s', item.text);
      onShowToast('Hook inserted into 0–3s spotlight', 'info');
    } else if (item.category === 'cta') {
      patchEditor('cta', item.text);
      onShowToast('CTA inserted', 'info');
    } else if (item.category === 'audio') {
      patchEditor('audioIdea', item.text);
      onShowToast('Audio reference applied', 'info');
    } else {
      patchEditor(
        'visualBrollNotes',
        editor.visualBrollNotes ? `${editor.visualBrollNotes}\n${item.text}` : item.text
      );
      onShowToast('Format cue appended to B-Roll notes', 'info');
    }
  }

  function appendHashtag(tag: string) {
    if (!editor) return;
    if (!editor.hashtags.includes(tag)) {
      patchEditor('hashtags', [...editor.hashtags, tag]);
      onShowToast(`Added ${tag}`, 'info');
    }
  }

  function openHelperOn(tab: HelperTab) {
    setHelperTab(tab);
    setDrawerOpen(true);
  }

  return (
    <div className="ux-stack">
      <div
        className={`ux-studio-grid ${drawerOpen && editor ? 'ux-studio-grid--with-drawer' : ''}`}
      >
        {/* Layer 1A — Slim, Airy Left Script Selector Rail */}
        <aside
          className="ux-card"
          aria-label="Script library"
          style={{
            gap: 14,
            padding: '16px 12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 4px',
            }}
          >
            <span className="ux-kicker ux-kicker--muted">
              Scripts ({scripts.length})
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <Button
              variant="secondary"
              size="xs"
              leftIcon={<Plus size={12} aria-hidden="true" />}
              onClick={handleNewScript}
            >
              New
            </Button>
            <Button
              variant="outline"
              size="xs"
              leftIcon={<Sparkles size={12} aria-hidden="true" />}
              onClick={() => setAiOpen(true)}
            >
              AI Draft
            </Button>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              maxHeight: '62vh',
              overflowY: 'auto',
              paddingRight: 2,
            }}
          >
            {loading ? (
              <div style={{ padding: '18px 8px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                Loading scripts…
              </div>
            ) : scripts.length === 0 ? (
              <div
                style={{
                  padding: '22px 10px',
                  textAlign: 'center',
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                  lineHeight: 1.5,
                }}
              >
                No scripts yet. Start a blank page or let AI draft one.
              </div>
            ) : (
              scripts.map((s) => {
                const selected = s.id === activeId;
                const dotColor = getStatusDotColor(s.status);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectScript(s)}
                    title={s.title}
                    aria-current={selected ? 'true' : undefined}
                    style={{
                      textAlign: 'left',
                      padding: '10px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: `1px solid ${
                        selected
                          ? 'color-mix(in srgb, var(--branch-accent, var(--accent-indigo)) 46%, var(--border-default))'
                          : 'transparent'
                      }`,
                      background: selected ? 'var(--bg-elevated)' : 'transparent',
                      boxShadow: selected ? 'var(--shadow-sm)' : 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      transition: 'background 150ms ease, border-color 150ms ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-label={`Status: ${s.status}`}
                        title={`Status: ${s.status}`}
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: dotColor,
                          boxShadow: selected ? `0 0 8px ${dotColor}` : 'none',
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: selected ? 600 : 500,
                          color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.title}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        paddingLeft: 15,
                        fontSize: 11,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.pillarName || 'General'}
                      </span>
                      <span className="font-mono tabular-nums" style={{ flexShrink: 0 }}>
                        ~{s.estimatedDurationSec}s
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Layer 1B — Calm Writer-First Teleprompter Document Canvas */}
        {!editor ? (
          <div className="ux-card" style={{ padding: 40 }}>
            <EmptyState
              icon={<Clapperboard size={24} aria-hidden="true" />}
              title="Open a script to begin writing"
              description="Craft 0–3s spotlight hooks, retention arcs, and crisp CTAs on a distraction-free teleprompter canvas."
              action={
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Sparkles size={14} aria-hidden="true" />}
                    onClick={() => setAiOpen(true)}
                  >
                    AI Draft Script
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus size={14} aria-hidden="true" />}
                    onClick={handleNewScript}
                  >
                    New Blank Script
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <section
            className="ux-card"
            aria-label="Script teleprompter editor"
            style={{
              padding: '24px 30px 30px',
              gap: 24,
            }}
          >
            {/* Top Floating / Calm Studio Control Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                paddingBottom: 16,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              {/* Spoken Duration Pill + Subtle Status */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Badge
                  tone={pacing.tone}
                  size="md"
                  className="font-mono tabular-nums"
                  title={`${spokenStats.words} spoken words estimated at 150 WPM`}
                >
                  <Clock size={12} aria-hidden="true" />
                  <span>
                    ~{spokenStats.seconds}s · {pacing.label}
                  </span>
                </Badge>
                <span className="ux-meta-quiet font-mono tabular-nums">
                  {spokenStats.words}w @ 150 WPM
                </span>
              </div>

              {/* Save + Helper Drawer Toggle + ONE Prominent Send to Drafts CTA */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDrawerOpen((v) => !v)}
                  leftIcon={
                    drawerOpen ? (
                      <PanelRightClose size={14} aria-hidden="true" />
                    ) : (
                      <PanelRightOpen size={14} aria-hidden="true" />
                    )
                  }
                  title={
                    drawerOpen
                      ? 'Collapse helper drawer for focus mode'
                      : 'Open B-Roll, Hooks & Brand DNA helper drawer'
                  }
                >
                  {drawerOpen ? 'Focus' : 'Helpers'}
                </Button>

                <Button
                  variant={dirty ? 'secondary' : 'ghost'}
                  size="sm"
                  loading={saving}
                  leftIcon={
                    dirty ? (
                      <Save size={14} aria-hidden="true" />
                    ) : (
                      <Check size={14} aria-hidden="true" />
                    )
                  }
                  onClick={() => void saveActiveScript(false)}
                >
                  {dirty ? 'Save' : 'Saved'}
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  loading={promoting}
                  rightIcon={<ArrowRight size={14} aria-hidden="true" />}
                  onClick={handlePromoteToDrafts}
                >
                  Send to Drafts
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDeleteActive}
                  aria-label="Delete script"
                  title="Delete script"
                  style={{ padding: '0 8px', color: 'var(--text-muted)' }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Document Title + Quiet Inline Pillar & Status Selectors */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea
                ref={titleRef}
                rows={1}
                value={editor.title}
                onChange={(e) =>
                  patchEditor('title', e.target.value.replace(/\r?\n/g, ' '))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Untitled Reel Script…"
                aria-label="Script title"
                style={{
                  width: '100%',
                  display: 'block',
                  border: 0,
                  background: 'transparent',
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(21px, 2.05vw, 26px)',
                  fontWeight: 700,
                  letterSpacing: '-0.028em',
                  lineHeight: 1.24,
                  color: 'var(--text-primary)',
                  padding: '2px 0',
                  margin: 0,
                  outline: 'none',
                  resize: 'none',
                  overflow: 'hidden',
                  overflowWrap: 'break-word',
                  whiteSpace: 'pre-wrap',
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <select
                  className="ui-select"
                  style={{
                    width: 'auto',
                    padding: '4px 10px',
                    fontSize: 12,
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--bg-subtle)',
                  }}
                  value={editor.pillarName}
                  onChange={(e) => patchEditor('pillarName', e.target.value)}
                  aria-label="Script content pillar"
                >
                  <option value="">General Pillar</option>
                  {hub.brandDna.contentPillars.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  className="ui-select"
                  style={{
                    width: 'auto',
                    padding: '4px 10px',
                    fontSize: 12,
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--bg-subtle)',
                  }}
                  value={editor.status}
                  onChange={(e) => patchEditor('status', e.target.value as ScriptStatus)}
                  aria-label="Script status"
                >
                  <option value="draft">Draft</option>
                  <option value="review">In Review</option>
                  <option value="approved">Approved</option>
                  <option value="promoted">Promoted</option>
                </select>
              </div>
            </div>

            {/* Distinct Warm Gold/Rose Hook (0-3s) Spotlight Block */}
            <section className="ux-hook-spotlight" aria-label="Opening hook">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    className="ux-kicker"
                    style={{ color: 'var(--atmo-signal-gold-ink, var(--accent-amber))' }}
                  >
                    Hook · 0–3s Spotlight
                  </span>
                  {spokenStats.hookWords > 0 && (
                    <span className="ux-meta-quiet font-mono tabular-nums">
                      ~{spokenStats.hookSeconds}s · {spokenStats.hookWords}w
                    </span>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="xs"
                  loading={tightening}
                  leftIcon={<Wand2 size={12} aria-hidden="true" />}
                  onClick={handleTightenHook}
                >
                  Tighten Hook
                </Button>
              </div>

              <textarea
                className="ux-teleprompter-textarea"
                rows={2}
                style={{
                  minHeight: 62,
                  fontSize: 17.5,
                  fontWeight: 600,
                  lineHeight: 1.5,
                }}
                value={editor.hook0to3s}
                onChange={(e) => patchEditor('hook0to3s', e.target.value)}
                placeholder="Write the first 7–14 spoken words that stop the scroll…"
                aria-label="Hook 0 to 3 seconds"
              />
            </section>

            {/* Generous, Uncrowded Retention Body Editor */}
            <section
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              aria-label="Retention body"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span className="ux-kicker ux-kicker--muted">
                  Retention Body · Spoken Flow
                </span>
                {spokenStats.bodyWords > 0 && (
                  <span className="ux-meta-quiet font-mono tabular-nums">
                    ~{spokenStats.bodySeconds}s · {spokenStats.bodyWords}w
                  </span>
                )}
              </div>

              <textarea
                className="ux-teleprompter-textarea"
                rows={9}
                style={{ minHeight: 220 }}
                value={editor.retentionBody}
                onChange={(e) => patchEditor('retentionBody', e.target.value)}
                placeholder={
                  'Beat 1 — Frame the tension or common mistake.\n\nBeat 2 — Deliver the counter-intuitive insight with crisp proof.\n\nBeat 3 — Show the tangible payoff before transitioning to your CTA…'
                }
                aria-label="Retention body"
              />
            </section>

            <hr className="ux-divider" />

            {/* Clean, Breathing CTA Editor */}
            <section
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              aria-label="Call to action"
            >
              <span className="ux-kicker ux-kicker--muted">
                Call to Action · Save / Share / Comment
              </span>
              <textarea
                className="ux-teleprompter-textarea"
                rows={2}
                style={{ minHeight: 54, fontSize: 15.5, fontWeight: 500, lineHeight: 1.6 }}
                value={editor.cta}
                onChange={(e) => patchEditor('cta', e.target.value)}
                placeholder="e.g., Comment 'SETUP' and I'll send you the exact checklist."
                aria-label="Call to action"
              />
            </section>

            {/* Subtle Footer Link to Open Production Cues Drawer when Collapsed */}
            {!drawerOpen && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingTop: 14,
                  borderTop: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                }}
              >
                <span className="ux-meta-quiet">
                  {productionCueCount > 0
                    ? `${productionCueCount} production cue${productionCueCount === 1 ? '' : 's'} attached`
                    : 'Add B-Roll cues, on-screen text, audio, or caption draft'}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Button
                    variant="ghost"
                    size="xs"
                    leftIcon={<Film size={12} aria-hidden="true" />}
                    onClick={() => openHelperOn('production')}
                  >
                    B-Roll & Text
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    leftIcon={<Sparkles size={12} aria-hidden="true" />}
                    onClick={() => openHelperOn('hooks')}
                  >
                    Insert Hook
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    leftIcon={<BookOpen size={12} aria-hidden="true" />}
                    onClick={() => openHelperOn('dna')}
                  >
                    Brand DNA
                  </Button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Layer 2 — Single-Focus Right Helper Drawer */}
        {drawerOpen && editor && (
          <aside
            className="ux-card"
            aria-label="Script helper drawer"
            style={{
              padding: 18,
              gap: 16,
            }}
          >
            {/* Segmented Tab Control — Strictly ONE Helper Panel Visible at a Time */}
            <div
              role="tablist"
              aria-label="Helper companion panels"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 4,
                padding: 4,
                borderRadius: 'var(--radius-full)',
                background: 'var(--atmo-tabs-track, var(--bg-subtle))',
                border: '1px solid var(--atmo-hairline-faint, var(--border-default))',
              }}
            >
              {(
                [
                  { id: 'production', label: 'B-Roll & Text' },
                  { id: 'hooks', label: 'Insert Hook' },
                  { id: 'dna', label: 'Brand DNA' },
                ] as Array<{ id: HelperTab; label: string }>
              ).map((tab) => {
                const active = helperTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setHelperTab(tab.id)}
                    style={{
                      height: 30,
                      padding: '0 6px',
                      borderRadius: 'var(--radius-full)',
                      border: `1px solid ${
                        active ? 'var(--atmo-hairline, var(--border-default))' : 'transparent'
                      }`,
                      background: active
                        ? 'var(--atmo-tab-active-bg, var(--bg-elevated))'
                        : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      boxShadow: active ? 'var(--shadow-sm)' : 'none',
                      transition: 'background 150ms ease, color 150ms ease',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab 1: B-Roll, On-Screen Text, Audio & Caption */}
            {helperTab === 'production' && (
              <div
                role="tabpanel"
                aria-label="B-Roll and text overlays"
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <label className="ui-field">
                  <span className="ui-label">Visual / B-Roll Cues</span>
                  <textarea
                    className="ui-textarea"
                    rows={4}
                    value={editor.visualBrollNotes}
                    onChange={(e) => patchEditor('visualBrollNotes', e.target.value)}
                    placeholder="Camera moves, cutaways, screen captures, lighting shifts…"
                  />
                </label>

                <label className="ui-field">
                  <span className="ui-label">On-Screen Text Overlays</span>
                  <textarea
                    className="ui-textarea"
                    rows={4}
                    value={editor.onScreenText}
                    onChange={(e) => patchEditor('onScreenText', e.target.value)}
                    placeholder="Bold 0–2s title card, key step callouts, retention captions…"
                  />
                </label>

                <label className="ui-field">
                  <span className="ui-label">Audio / Sound Idea</span>
                  <input
                    className="ui-input"
                    value={editor.audioIdea}
                    onChange={(e) => patchEditor('audioIdea', e.target.value)}
                    placeholder="Trending track or SFX rhythm cue"
                  />
                </label>

                <label className="ui-field">
                  <span className="ui-label">Caption Draft</span>
                  <textarea
                    className="ui-textarea"
                    rows={3}
                    value={editor.captionDraft}
                    onChange={(e) => patchEditor('captionDraft', e.target.value)}
                    placeholder="Syncs straight into Drafts Pipeline…"
                  />
                </label>

                <label className="ui-field">
                  <span className="ui-label">Hashtags</span>
                  <input
                    className="ui-input"
                    value={editor.hashtags.join(' ')}
                    onChange={(e) =>
                      patchEditor(
                        'hashtags',
                        e.target.value
                          .split(/[\s,]+/)
                          .filter(Boolean)
                          .map((t) => (t.startsWith('#') ? t : `#${t}`))
                      )
                    }
                    placeholder="#reels #filmmaking"
                  />
                </label>
              </div>
            )}

            {/* Tab 2: Quick-Insert Hooks, CTAs & Audio */}
            {helperTab === 'hooks' && (
              <div
                role="tabpanel"
                aria-label="Insert saved hooks"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div className="ux-chip-row">
                  {(['all', 'hook', 'cta', 'audio', 'format'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`ux-chip ${hookCategoryFilter === cat ? 'ux-chip--active' : ''}`}
                      style={{ height: 26, padding: '0 10px', fontSize: 11, textTransform: 'capitalize' }}
                      onClick={() => setHookCategoryFilter(cat)}
                    >
                      {cat === 'all' ? `All (${hooks.length})` : cat}
                    </button>
                  ))}
                </div>

                {filteredHooks.length === 0 ? (
                  <p className="ux-meta-quiet" style={{ padding: '16px 4px' }}>
                    No saved items in this category yet. Save hooks from Analytics or Calendar & Hooks to insert with one click.
                  </p>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      maxHeight: '56vh',
                      overflowY: 'auto',
                      paddingRight: 2,
                    }}
                  >
                    {filteredHooks.slice(0, 16).map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '12px 13px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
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
                          <Badge
                            tone={item.category === 'hook' ? 'viral' : 'info'}
                            size="sm"
                          >
                            {item.category}
                          </Badge>
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => insertFromLibrary(item)}
                          >
                            Insert
                          </Button>
                        </div>
                        <p
                          className={item.category === 'hook' ? 'ux-serif-accent' : undefined}
                          style={{
                            fontSize: item.category === 'hook' ? 16 : 12.5,
                            color: item.category === 'hook' ? undefined : 'var(--text-primary)',
                            lineHeight: 1.4,
                          }}
                        >
                          {item.category === 'hook' ? `“${item.text}”` : item.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Brand DNA Reference */}
            {helperTab === 'dna' && (
              <div
                role="tabpanel"
                aria-label="Brand DNA reference"
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="ux-kicker ux-kicker--muted">Tone of Voice</span>
                  <p style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                    {hub.brandDna.toneOfVoice || 'Not defined yet in Brand DNA.'}
                  </p>
                </div>

                <hr className="ux-divider" />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="ux-kicker ux-kicker--muted">Target Audience</span>
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {hub.brandDna.targetAudience || 'Not defined yet in Brand DNA.'}
                  </p>
                </div>

                {hub.brandDna.hookPatterns.length > 0 && (
                  <>
                    <hr className="ux-divider" />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="ux-kicker ux-kicker--muted">Signature Hook Formulas</span>
                      {hub.brandDna.hookPatterns.slice(0, 4).map((pattern) => (
                        <button
                          key={pattern}
                          type="button"
                          onClick={() => {
                            patchEditor('hook0to3s', pattern);
                            onShowToast('Hook pattern inserted', 'info');
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '9px 11px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                            fontSize: 12.5,
                            lineHeight: 1.45,
                            cursor: 'pointer',
                          }}
                          title="Click to apply pattern to Hook 0–3s"
                        >
                          {pattern}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {hub.brandDna.topHashtags.length > 0 && (
                  <>
                    <hr className="ux-divider" />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="ux-kicker ux-kicker--muted">
                        Quick-Append Hashtags
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {hub.brandDna.topHashtags.slice(0, 10).map((tag) => {
                          const added = editor.hashtags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => appendHashtag(tag)}
                              className={`ui-badge ui-badge--sm ${
                                added ? 'ui-badge--success' : 'ui-badge--brand'
                              }`}
                              style={{ cursor: 'pointer' }}
                              title={added ? 'Already in script' : 'Click to append hashtag'}
                            >
                              {added ? '✓ ' : '+ '}
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Layer 3 — AI Draft Script Modal */}
      <NativeDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title="AI Draft Structured Script"
        subtitle={`Writes Hook [0–3s], Retention Body, B-Roll cues, On-Screen Text, and CTA in ${hub.brandDna.toneOfVoice || 'your brand'} voice.`}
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
              onClick={handleGenerateScript}
            >
              Generate Script
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleGenerateScript}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="ui-field">
            <span className="ui-label">Topic / Working Title *</span>
            <input
              className="ui-input"
              required
              value={aiTitle}
              onChange={(e) => setAiTitle(e.target.value)}
              placeholder="e.g., Why 90% of Talking-Head Reels Die at Second 4"
            />
          </label>
          <label className="ui-field">
            <span className="ui-label">Starting Hook Idea (optional)</span>
            <input
              className="ui-input"
              value={aiHook}
              onChange={(e) => setAiHook(e.target.value)}
              placeholder="Leave blank to let AI craft a 0–3s pattern interrupt"
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="ui-field">
              <span className="ui-label">Content Pillar</span>
              <select
                className="ui-select"
                value={aiPillar}
                onChange={(e) => setAiPillar(e.target.value)}
              >
                <option value="">Auto</option>
                {hub.brandDna.contentPillars.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">Target Duration (sec)</span>
              <input
                type="number"
                min={15}
                max={90}
                className="ui-input tabular-nums"
                value={aiDuration}
                onChange={(e) => setAiDuration(Number(e.target.value) || 40)}
              />
            </label>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
