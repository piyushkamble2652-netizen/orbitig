import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Orbit, Plus, RefreshCw } from 'lucide-react';
import type {
  Account,
  AgentReachDoctorStatus,
  AppSettingsPublic,
  BranchId,
  HubSummary,
  IngestAccountResult,
} from '@shared/types';
import {
  BRANCH_META,
  BRANCH_ORDER,
  type BranchViewProps,
  type SettingsTab,
  type ToastItem,
  type ToastTone,
} from '@client/features/types';
import {
  AnalyticsView,
  BrandDnaView,
  CalendarHooksView,
  CompetitorsView,
  DraftsPipelineView,
  IdeasView,
  ScriptStudioView,
  SwipeVaultView,
} from '@client/features/index';
import { api } from '@client/lib/api';
import { Button, EmptyState, ToastStack } from '@client/components/ui/Primitives';
import { RadialHubCanvas } from '@client/components/canvas/RadialHubCanvas';
import { TopBar, type ThemeMode, type ViewMode } from '@client/components/shell/TopBar';
import { SidebarNav } from '@client/components/shell/SidebarNav';
import { PlugInAccountModal } from '@client/components/shell/PlugInAccountModal';
import { SettingsModal } from '@client/components/shell/SettingsModal';

const THEME_STORAGE_KEY = 'orbitig-theme';
const ACCOUNT_STORAGE_KEY = 'orbitig-active-account';

function getInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

function applyThemeToDocument(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme;
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [viewMode, setViewMode] = useState<ViewMode>('canvas');
  const [activeBranch, setActiveBranch] = useState<BranchId | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(undefined);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACCOUNT_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [hub, setHub] = useState<HubSummary | null>(null);
  const [settings, setSettings] = useState<AppSettingsPublic | null>(null);
  const [doctor, setDoctor] = useState<AgentReachDoctorStatus | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [plugInOpen, setPlugInOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('ai');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [planetMenuOpen, setPlanetMenuOpen] = useState(false);
  const planetMenuRef = useRef<HTMLDivElement | null>(null);

  // Apply theme & keep <meta name="color-scheme"> synchronized (Modern Web Guidance)
  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Close compact Planet Switcher dropdown on outside click
  useEffect(() => {
    if (!planetMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (planetMenuRef.current && !planetMenuRef.current.contains(e.target as Node)) {
        setPlanetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [planetMenuOpen]);

  // Allow Escape to close Planet Switcher first, or return from Workspace Sheet to 3D Solar System
  useEffect(() => {
    if (viewMode !== 'canvas' || activeBranch === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (planetMenuOpen) {
        setPlanetMenuOpen(false);
        return;
      }
      if (document.querySelector('dialog[open]')) return;
      setActiveBranch(null);
      setSelectedItemId(undefined);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode, activeBranch, planetMenuOpen]);

  const showToast = useCallback(
    (title: string, tone: ToastTone = 'info', description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadHub = useCallback(async (accountId: string) => {
    const summary = await api.getHub(accountId);
    setHub(summary);
    return summary;
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [acctList, appSettings] = await Promise.all([
        api.listAccounts(),
        api.getSettings().catch(() => null),
      ]);

      setAccounts(acctList);
      if (appSettings) setSettings(appSettings);

      if (acctList.length > 0) {
        const storedId = (() => {
          try {
            return localStorage.getItem(ACCOUNT_STORAGE_KEY);
          } catch {
            return null;
          }
        })();
        const chosen =
          acctList.find((a) => a.id === storedId)?.id ?? acctList[0].id;
        setActiveAccountId(chosen);
        await loadHub(chosen);
      } else {
        setActiveAccountId(null);
        setHub(null);
      }

      // Non-blocking background Agent-Reach doctor probe
      api
        .getAgentReachDoctor()
        .then((doc) => setDoctor(doc))
        .catch(() => {
          // optional diagnostic
        });
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the OrbitIG API at /api.'
      );
    } finally {
      setLoading(false);
    }
  }, [loadHub]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Listen for Meta Instagram OAuth popup completion messages
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; accountId?: string; handle?: string; reelsImported?: number; error?: string }
        | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'orbitig:meta-oauth-success' && data.accountId) {
        try {
          const [acctList, appSettings] = await Promise.all([
            api.listAccounts(),
            api.getSettings().catch(() => null),
          ]);
          setAccounts(acctList);
          if (appSettings) setSettings(appSettings);
          setActiveAccountId(data.accountId);
          try {
            localStorage.setItem(ACCOUNT_STORAGE_KEY, data.accountId);
          } catch {
            // ignore
          }
          await loadHub(data.accountId);
          setPlugInOpen(false);
          setActiveBranch(null);
          setViewMode('canvas');
          showToast(
            `Logged into @${(data.handle || 'instagram').replace(/^@/, '')} via Meta`,
            'success',
            `Synced ${data.reelsImported ?? 0} reels & populated Brand DNA.`
          );
        } catch (err) {
          showToast(
            'Meta login succeeded, refresh failed',
            'warning',
            err instanceof Error ? err.message : undefined
          );
        }
      } else if (data.type === 'orbitig:meta-oauth-error') {
        showToast('Meta Instagram Login failed', 'error', data.error);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadHub, showToast]);

  const handleSelectAccount = useCallback(
    async (accountId: string) => {
      setActiveAccountId(accountId);
      setSelectedItemId(undefined);
      try {
        localStorage.setItem(ACCOUNT_STORAGE_KEY, accountId);
      } catch {
        // ignore
      }
      try {
        await loadHub(accountId);
      } catch (err) {
        showToast(
          'Could not switch account',
          'error',
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [loadHub, showToast]
  );

  const handleRefreshHub = useCallback(async () => {
    if (!activeAccountId) return;
    try {
      const [acctList, summary] = await Promise.all([
        api.listAccounts(),
        api.getHub(activeAccountId),
      ]);
      setAccounts(acctList);
      setHub(summary);
    } catch (err) {
      showToast(
        'Failed to refresh Hub summary',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  }, [activeAccountId, showToast]);

  const handleSyncAccount = useCallback(async () => {
    if (!activeAccountId) return;
    setSyncing(true);
    try {
      const res = await api.syncAccount(activeAccountId);
      await handleRefreshHub();
      showToast(
        `Synced @${res.account.handle.replace(/^@/, '')}`,
        res.warnings.length > 0 ? 'warning' : 'success',
        res.warnings[0] ?? `${res.reelsImported} reels checked via ${res.sourceUsed}`
      );
    } catch (err) {
      showToast(
        'Sync failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSyncing(false);
    }
  }, [activeAccountId, handleRefreshHub, showToast]);

  const handleNavigateBranch = useCallback((branchId: BranchId, itemId?: string) => {
    setActiveBranch(branchId);
    setSelectedItemId(itemId);
    setPlanetMenuOpen(false);
  }, []);

  const handleReturnToSolarSystem = useCallback(() => {
    setViewMode('canvas');
    setActiveBranch(null);
    setSelectedItemId(undefined);
  }, []);

  const handleChangeViewMode = useCallback(
    (nextMode: ViewMode) => {
      setViewMode(nextMode);
      if (nextMode === 'sidebar' && !activeBranch) {
        setActiveBranch('brand-dna');
      } else if (nextMode === 'canvas') {
        setActiveBranch(null);
        setSelectedItemId(undefined);
      }
    },
    [activeBranch]
  );

  const handleOpenSettings = useCallback((tab: SettingsTab = 'ai') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const handlePlugInSuccess = useCallback(
    async (result: IngestAccountResult) => {
      const acctList = await api.listAccounts().catch(() => [...accounts, result.account]);
      setAccounts(acctList);
      setActiveAccountId(result.account.id);
      try {
        localStorage.setItem(ACCOUNT_STORAGE_KEY, result.account.id);
      } catch {
        // ignore
      }
      await loadHub(result.account.id);
      setActiveBranch(null);
      setViewMode('canvas');
      showToast(
        `Plugged in @${result.account.handle.replace(/^@/, '')}`,
        result.warnings.length > 0 ? 'warning' : 'success',
        result.warnings[0] ?? `Brand DNA detected: ${result.brandDna.niche}`
      );
    },
    [accounts, loadHub, showToast]
  );

  const activeAccount =
    hub?.account ?? accounts.find((a) => a.id === activeAccountId) ?? null;

  const renderBranchView = (branchId: BranchId) => {
    if (!hub) return null;
    const commonProps: BranchViewProps = {
      accountId: hub.account.id,
      hub,
      onRefreshHub: handleRefreshHub,
      onNavigateBranch: handleNavigateBranch,
      onShowToast: showToast,
      onOpenSettings: handleOpenSettings,
      selectedItemId,
    };

    switch (branchId) {
      case 'brand-dna':
        return <BrandDnaView {...commonProps} />;
      case 'analytics':
        return <AnalyticsView {...commonProps} />;
      case 'competitors':
        return <CompetitorsView {...commonProps} />;
      case 'swipe-vault':
        return <SwipeVaultView {...commonProps} />;
      case 'ideas':
        return <IdeasView {...commonProps} />;
      case 'scripts':
        return <ScriptStudioView {...commonProps} />;
      case 'drafts':
        return <DraftsPipelineView {...commonProps} />;
      case 'calendar-hooks':
        return <CalendarHooksView {...commonProps} />;
    }
  };

  const renderWorkspaceSheet = (branchId: BranchId, docked: boolean) => {
    const meta = BRANCH_META[branchId];
    const branchIdx = BRANCH_ORDER.indexOf(branchId);
    const indexNumber = String(branchIdx + 1).padStart(2, '0');

    return (
      <section
        key={branchId}
        className={`workspace-sheet ${docked ? 'workspace-sheet--docked' : ''}`}
        style={{ '--branch-accent': meta.accent } as React.CSSProperties}
        aria-label={meta.label}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="workspace-header">
          <div className="workspace-header__left">
            <Button
              variant="secondary"
              size="sm"
              className="workspace-header__back"
              leftIcon={<ArrowLeft size={14} aria-hidden="true" />}
              onClick={handleReturnToSolarSystem}
            >
              Solar System
            </Button>

            <span className="workspace-header__divider" aria-hidden="true" />

            <div className="workspace-header__title-block">
              <div className="workspace-header__eyebrow">
                <span className="workspace-header__planet-dot" aria-hidden="true" />
                <span>
                  <span style={{ color: 'var(--branch-accent-ink, var(--branch-accent))' }}>
                    ORBIT {indexNumber}
                  </span>{' '}
                  {hub?.account?.handle
                    ? `· @${hub.account.handle.replace(/^@/, '')}`
                    : '// OBSERVATORY'}
                </span>
              </div>
              <div className="workspace-header__title-row">
                <h1 className="workspace-header__title">{meta.label}</h1>
                <span className="workspace-header__editorial-sub">{meta.description}</span>
              </div>
            </div>
          </div>

          {/* Sleek Compact Planet Switcher Dropdown */}
          <div className="planet-switcher" ref={planetMenuRef}>
            <button
              type="button"
              className="planet-switcher__trigger"
              aria-haspopup="menu"
              aria-expanded={planetMenuOpen}
              onClick={() => setPlanetMenuOpen((v) => !v)}
            >
              <span
                className="planet-switcher__item-dot"
                aria-hidden="true"
                style={{
                  background: meta.accent,
                  boxShadow: `0 0 10px ${meta.accent}`,
                }}
              />
              <span>Switch Planet</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                style={{
                  color: 'var(--text-muted)',
                  transform: planetMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 160ms ease',
                }}
              />
            </button>

            {planetMenuOpen && (
              <div
                className="planet-switcher__menu"
                role="menu"
                aria-label="Switch orbital planet"
              >
                {BRANCH_ORDER.map((id, idx) => {
                  const sibling = BRANCH_META[id];
                  const isCurrent = id === branchId;
                  const num = String(idx + 1).padStart(2, '0');
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitem"
                      className={`planet-switcher__item ${
                        isCurrent ? 'planet-switcher__item--active' : ''
                      }`}
                      style={{ '--pill-accent': sibling.accent } as React.CSSProperties}
                      onClick={() => handleNavigateBranch(id)}
                    >
                      <span className="planet-switcher__item-idx">{num}</span>
                      <span
                        className="planet-switcher__item-dot"
                        aria-hidden="true"
                        style={{
                          background: sibling.accent,
                          boxShadow: isCurrent ? `0 0 10px ${sibling.accent}` : 'none',
                        }}
                      />
                      <span className="planet-switcher__item-text">
                        <span className="planet-switcher__item-name">{sibling.label}</span>
                        <span className="planet-switcher__item-desc">{sibling.description}</span>
                      </span>
                      {isCurrent && (
                        <Check
                          size={14}
                          aria-hidden="true"
                          style={{
                            color: 'var(--branch-accent-ink, var(--branch-accent))',
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        <div className="workspace-scroll">
          <div className="workspace-inner">{renderBranchView(branchId)}</div>
        </div>
      </section>
    );
  };

  return (
    <div className="app-shell">
      <TopBar
        accounts={accounts}
        activeAccount={activeAccount}
        viewMode={viewMode}
        theme={theme}
        settings={settings}
        doctor={doctor}
        onSelectAccount={handleSelectAccount}
        onOpenPlugIn={() => setPlugInOpen(true)}
        onChangeViewMode={handleChangeViewMode}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenSettings={handleOpenSettings}
        onGoHome={handleReturnToSolarSystem}
      />

      <main className="app-body">
        {loading ? (
          <div className="app-center-state">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <span
                className="brand-mark__orb"
                style={{ width: 48, height: 48 }}
              >
                <Orbit size={24} />
              </span>
              <span className="editorial-index">SOLAR SYSTEM · INITIALIZING</span>
              <span className="font-editorial" style={{ fontSize: 18, color: 'var(--text-secondary)' }}>
                Calibrating your OrbitIG Observatory…
              </span>
            </div>
          </div>
        ) : loadError ? (
          <div className="app-center-state">
            <EmptyState
              icon={<Orbit size={22} />}
              title="Cannot connect to OrbitIG server"
              description={loadError}
              action={
                <Button
                  variant="primary"
                  leftIcon={<RefreshCw size={14} />}
                  onClick={() => void bootstrap()}
                >
                  Retry Connection
                </Button>
              }
            />
          </div>
        ) : !hub ? (
          <div className="app-center-state">
            <EmptyState
              icon={<Orbit size={22} />}
              title="Connect your Instagram account via Meta"
              description="Log in directly through Meta's official Instagram API to pull your Reels and private Insights, then let Agent-Reach analyze competitors."
              action={
                <Button
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={() => setPlugInOpen(true)}
                >
                  Login with Instagram
                </Button>
              }
            />
          </div>
        ) : viewMode === 'canvas' ? (
          <div className="cosmos-stage">
            {/* Living 3D Solar System stays mounted continuously behind the workspace */}
            <div className="cosmos-stage__canvas">
              <RadialHubCanvas
                hub={hub}
                syncing={syncing}
                theme={theme}
                focusedBranch={activeBranch}
                onSync={handleSyncAccount}
                onOpenBranch={(branchId) => handleNavigateBranch(branchId)}
                onPlugInAccount={() => setPlugInOpen(true)}
              />
            </div>

            {/* Frosted-Glass Floating Workspace Sheet glides smoothly over the 3D cosmos */}
            {activeBranch !== null && (
              <div
                className="workspace-stage"
                onClick={handleReturnToSolarSystem}
              >
                {renderWorkspaceSheet(activeBranch, false)}
              </div>
            )}
          </div>
        ) : (
          <div className="sidebar-layout">
            <SidebarNav
              hub={hub}
              activeBranch={activeBranch}
              syncing={syncing}
              onSelectBranch={(branchId) => handleNavigateBranch(branchId)}
              onBackToHub={handleReturnToSolarSystem}
              onSync={handleSyncAccount}
              onOpenPlugIn={() => setPlugInOpen(true)}
              onOpenSettings={handleOpenSettings}
            />
            {renderWorkspaceSheet(activeBranch ?? 'brand-dna', true)}
          </div>
        )}
      </main>

      <PlugInAccountModal
        open={plugInOpen}
        settings={settings}
        onClose={() => setPlugInOpen(false)}
        onSuccess={handlePlugInSuccess}
        onSettingsUpdated={(next) => setSettings(next)}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        accountId={activeAccount?.id ?? null}
        accountHandle={activeAccount?.handle}
        settings={settings}
        doctor={doctor}
        onClose={() => setSettingsOpen(false)}
        onSettingsUpdated={(next) => setSettings(next)}
        onDoctorUpdated={(next) => setDoctor(next)}
        onShowToast={showToast}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
