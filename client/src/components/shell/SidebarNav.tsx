import React from 'react';
import { Orbit, Plus, RefreshCw, Settings } from 'lucide-react';
import type { BranchId, HubSummary } from '@shared/types';
import { BRANCH_META, BRANCH_ORDER, type SettingsTab } from '@client/features/types';
import {
  formatCompactNumber,
  formatDataSourceLabel,
  getInitials,
} from '@client/lib/format';
import { Badge, Button } from '@client/components/ui/Primitives';

export interface SidebarNavProps {
  hub: HubSummary;
  activeBranch: BranchId | null;
  syncing: boolean;
  onSelectBranch: (branchId: BranchId) => void;
  onBackToHub: () => void;
  onSync: () => void;
  onOpenPlugIn: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
}

export function SidebarNav({
  hub,
  activeBranch,
  syncing,
  onSelectBranch,
  onBackToHub,
  onSync,
  onOpenPlugIn,
  onOpenSettings,
}: SidebarNavProps) {
  const { account, brandDna, stats, branches } = hub;

  return (
    <aside className="sidebar-nav" aria-label="Orbital Workspace Rail">
      {/* Compact Account Observatory Card */}
      <div className="sidebar-nav__account">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="account-switcher__avatar" style={{ width: 36, height: 36, fontSize: 13 }}>
            {account.avatarUrl ? (
              <img src={account.avatarUrl} alt={account.displayName} />
            ) : (
              getInitials(account.displayName || account.handle)
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              className="font-display"
              style={{
                fontWeight: 700,
                fontSize: 14,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              @{account.handle.replace(/^@/, '')}
            </div>
            <div className="font-mono tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {formatCompactNumber(account.followersCount)} · {stats.totalReels} reels
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <Badge tone="brand" size="sm">
            {brandDna.niche || 'Creator'}
          </Badge>
          <Badge tone="neutral" size="sm">
            {formatDataSourceLabel(account.dataSource)}
          </Badge>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <Button
            variant="outline"
            size="xs"
            fullWidth
            loading={syncing}
            leftIcon={<RefreshCw size={12} aria-hidden="true" />}
            onClick={onSync}
          >
            Sync
          </Button>
          <Button
            variant="secondary"
            size="xs"
            fullWidth
            leftIcon={<Orbit size={12} aria-hidden="true" />}
            onClick={onBackToHub}
          >
            Solar System
          </Button>
        </div>
      </div>

      {/* 8 Numbered Orbital Planet Branches (01–08) */}
      <nav className="sidebar-nav__list" aria-label="8 Orbital Planet Workspaces">
        <div className="editorial-index" style={{ padding: '4px 10px 6px' }}>
          Orbital Bodies · 01–08
        </div>

        {BRANCH_ORDER.map((branchId, idx) => {
          const meta = BRANCH_META[branchId];
          const kpi = branches[branchId];
          const isActive = activeBranch === branchId;
          const indexLabel = String(idx + 1).padStart(2, '0');

          return (
            <button
              key={branchId}
              type="button"
              className={`sidebar-nav__item ${isActive ? 'sidebar-nav__item--active' : ''}`}
              style={{ '--item-accent': meta.accent } as React.CSSProperties}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectBranch(branchId)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                <span className="sidebar-nav__index tabular-nums">{indexLabel}</span>
                <span
                  className="sidebar-nav__planet-dot"
                  aria-hidden="true"
                  style={{
                    background: meta.accent,
                    boxShadow: isActive
                      ? `0 0 12px ${meta.accent}, 0 0 4px ${meta.accent}`
                      : `0 0 8px ${meta.accent}66`,
                  }}
                />
                <span
                  style={{
                    fontSize: 13,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {meta.label}
                </span>
              </span>

              {kpi && (
                <span
                  className="font-mono tabular-nums"
                  style={{
                    fontSize: 10.5,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: isActive ? meta.accentBg : 'var(--bg-subtle)',
                    border: `1px solid ${isActive ? `${meta.accent}55` : 'var(--border-subtle)'}`,
                    color: isActive ? meta.accent : 'var(--text-muted)',
                    flexShrink: 0,
                  }}
                >
                  {kpi.count > 0 ? kpi.count : kpi.primaryMetric}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Actions */}
      <div
        style={{
          marginTop: 'auto',
          paddingTop: 12,
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <Button
          variant="primary"
          size="sm"
          fullWidth
          leftIcon={<Plus size={14} aria-hidden="true" />}
          onClick={onOpenPlugIn}
        >
          Plug In Account
        </Button>
        <Button
          variant="ghost"
          size="sm"
          fullWidth
          leftIcon={<Settings size={14} aria-hidden="true" />}
          onClick={() => onOpenSettings('ai')}
        >
          Integrations &amp; AI
        </Button>
      </div>
    </aside>
  );
}
