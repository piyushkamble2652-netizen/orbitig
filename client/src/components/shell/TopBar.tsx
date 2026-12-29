import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Moon,
  Orbit,
  PanelLeft,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import type { Account, AgentReachDoctorStatus, AppSettingsPublic } from '@shared/types';
import type { SettingsTab } from '@client/features/types';
import {
  formatCompactNumber,
  formatDataSourceLabel,
  getInitials,
} from '@client/lib/format';
import { Button } from '@client/components/ui/Primitives';

export type ViewMode = 'canvas' | 'sidebar';
export type ThemeMode = 'dark' | 'light';

export interface TopBarProps {
  accounts: Account[];
  activeAccount: Account | null;
  viewMode: ViewMode;
  theme: ThemeMode;
  settings: AppSettingsPublic | null;
  doctor: AgentReachDoctorStatus | null;
  onSelectAccount: (accountId: string) => void;
  onOpenPlugIn: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleTheme: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onGoHome: () => void;
}

export function TopBar({
  accounts,
  activeAccount,
  viewMode,
  theme,
  settings,
  doctor,
  onSelectAccount,
  onOpenPlugIn,
  onChangeViewMode,
  onToggleTheme,
  onOpenSettings,
  onGoHome,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const readyChannels = doctor?.channels.filter((c) => c.status === 'ready').length ?? 0;
  const agentReachState: 'ok' | 'warn' | 'off' = !doctor
    ? 'off'
    : doctor.installed && readyChannels > 0
      ? 'ok'
      : doctor.installed
        ? 'warn'
        : 'off';

  const metaConnected = Boolean(settings?.hasMetaAccessToken);

  return (
    <div className="topbar-float">
      <header className="topbar-pill" aria-label="OrbitIG Observatory Navigation">
        {/* Left: ORBIT.IG Mark + Sleek Account Switcher Pill */}
        <div className="topbar__left">
          <button
            type="button"
            className="brand-mark"
            onClick={onGoHome}
            title="Return to 3D Solar System"
          >
            <span className="brand-mark__orb" aria-hidden="true">
              <Orbit size={15} />
            </span>
            <span className="brand-mark__wordmark">
              ORBIT<span className="brand-mark__wordmark-dot">.</span>IG
            </span>
            <span className="brand-mark__live topbar__hide-md">
              <span className="brand-mark__live-dot" aria-hidden="true" />
              LIVE
            </span>
          </button>

          <div className="topbar-divider topbar__hide-sm" aria-hidden="true" />

          <div className="account-switcher" ref={switcherRef}>
            <button
              type="button"
              className="account-switcher__btn"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <span className="account-switcher__avatar">
                {activeAccount?.avatarUrl ? (
                  <img src={activeAccount.avatarUrl} alt="" />
                ) : (
                  getInitials(activeAccount?.displayName || activeAccount?.handle || 'IG')
                )}
              </span>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: 12.5,
                  maxWidth: 146,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeAccount ? `@${activeAccount.handle.replace(/^@/, '')}` : 'Select Account'}
              </span>
              <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div className="account-switcher__menu" role="menu">
                <div
                  className="editorial-index"
                  style={{ padding: '6px 10px 6px' }}
                >
                  Observatory Accounts ({accounts.length})
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    maxHeight: 264,
                    overflowY: 'auto',
                  }}
                >
                  {accounts.map((acc) => {
                    const isActive = acc.id === activeAccount?.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        role="menuitem"
                        className={`account-switcher__item ${
                          isActive ? 'account-switcher__item--active' : ''
                        }`}
                        onClick={() => {
                          onSelectAccount(acc.id);
                          setMenuOpen(false);
                        }}
                      >
                        <span className="account-switcher__avatar">
                          {acc.avatarUrl ? (
                            <img src={acc.avatarUrl} alt="" />
                          ) : (
                            getInitials(acc.displayName || acc.handle)
                          )}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            @{acc.handle.replace(/^@/, '')}
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-muted)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span className="font-mono tabular-nums">
                              {formatCompactNumber(acc.followersCount)}
                            </span>
                            <span>·</span>
                            <span>{formatDataSourceLabel(acc.dataSource)}</span>
                          </div>
                        </div>
                        {isActive && (
                          <Check
                            size={15}
                            style={{ color: 'var(--accent-primary)', flexShrink: 0 }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    height: 1,
                    background: 'var(--border-subtle)',
                    margin: '8px 4px',
                  }}
                />

                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  leftIcon={<Plus size={14} aria-hidden="true" />}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenPlugIn();
                  }}
                >
                  Plug In Account
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Center: Solar System / Sidebar Pill Toggle */}
        <div className="topbar__center">
          <div className="ui-tabs" role="tablist" aria-label="Workspace layout mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'canvas'}
              className={`ui-tab ${viewMode === 'canvas' ? 'ui-tab--active' : ''}`}
              onClick={() => onChangeViewMode('canvas')}
            >
              <Orbit size={13.5} aria-hidden="true" />
              <span>Solar System</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'sidebar'}
              className={`ui-tab ${viewMode === 'sidebar' ? 'ui-tab--active' : ''}`}
              onClick={() => onChangeViewMode('sidebar')}
            >
              <PanelLeft size={13.5} aria-hidden="true" />
              <span>Sidebar</span>
            </button>
          </div>
        </div>

        {/* Right: Compact Live Status Cluster, Atmosphere Toggle, Settings, + Plug In */}
        <div className="topbar__right">
          <div className="status-cluster topbar__hide-md" aria-label="Live integration status">
            <button
              type="button"
              className="status-cluster__btn"
              onClick={() => onOpenSettings('agent-reach')}
              title={`Agent-Reach CLI${doctor?.installed ? ` · ${readyChannels} ready` : ' · not detected'}`}
            >
              <span className={`status-dot status-dot--${agentReachState}`} aria-hidden="true" />
              <span>Reach{doctor?.installed ? ` · ${readyChannels}` : ''}</span>
            </button>
            <button
              type="button"
              className="status-cluster__btn"
              onClick={() => onOpenSettings('meta')}
              title={metaConnected ? 'Meta Graph API Connected' : 'Connect Meta Graph API'}
            >
              <span
                className={`status-dot ${metaConnected ? 'status-dot--ok' : 'status-dot--off'}`}
                aria-hidden="true"
              />
              <span>Meta</span>
            </button>
          </div>

          <button
            type="button"
            className="topbar-icon-btn"
            aria-label={
              theme === 'dark'
                ? 'Switch to Luminous Prism light mode'
                : 'Switch to Cosmic Observatory dark mode'
            }
            title={
              theme === 'dark'
                ? 'Luminous Prism (Light Mode)'
                : 'Cosmic Observatory (Dark Mode)'
            }
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? (
              <Sun size={15} aria-hidden="true" />
            ) : (
              <Moon size={15} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="topbar-icon-btn"
            aria-label="Open Studio Settings"
            title="Settings & Integrations"
            onClick={() => onOpenSettings('ai')}
          >
            <Settings size={15} aria-hidden="true" />
          </button>

          <Button
            variant="primary"
            size="sm"
            className="topbar-plugin-btn"
            leftIcon={<Plus size={14} aria-hidden="true" />}
            onClick={onOpenPlugIn}
          >
            <span className="topbar__hide-sm">Plug In</span>
          </Button>
        </div>
      </header>
    </div>
  );
}
