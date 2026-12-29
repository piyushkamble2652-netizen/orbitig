import type { BranchId, HubSummary } from '@shared/types';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

export type SettingsTab = 'ai' | 'meta' | 'agent-reach' | 'export';

export interface BranchViewProps {
  accountId: string;
  hub: HubSummary;
  onRefreshHub: () => Promise<void> | void;
  onNavigateBranch: (branchId: BranchId, selectedItemId?: string) => void;
  onShowToast: (title: string, tone?: ToastTone, description?: string) => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  selectedItemId?: string;
}

export type BranchIconName =
  | 'sparkles'
  | 'bar-chart-3'
  | 'radar'
  | 'bookmark'
  | 'lightbulb'
  | 'clapperboard'
  | 'kanban'
  | 'calendar-days';

export interface BranchMeta {
  id: BranchId;
  label: string;
  shortLabel: string;
  description: string;
  accent: string;
  accentBg: string;
  iconName: BranchIconName;
  shortcutKey: string;
}

export const BRANCH_ORDER: BranchId[] = [
  'brand-dna',
  'analytics',
  'competitors',
  'swipe-vault',
  'ideas',
  'scripts',
  'drafts',
  'calendar-hooks',
];

export const BRANCH_META: Record<BranchId, BranchMeta> = {
  'brand-dna': {
    id: 'brand-dna',
    label: 'Brand DNA',
    shortLabel: 'DNA',
    description: 'Niche, pillars, tone & hook voice',
    accent: '#EC4899',
    accentBg: 'rgba(236, 72, 153, 0.14)',
    iconName: 'sparkles',
    shortcutKey: '1',
  },
  analytics: {
    id: 'analytics',
    label: 'Reel Analytics',
    shortLabel: 'Analytics',
    description: 'Watch time, saves, shares & outliers',
    accent: '#F59E0B',
    accentBg: 'rgba(245, 158, 11, 0.14)',
    iconName: 'bar-chart-3',
    shortcutKey: '2',
  },
  competitors: {
    id: 'competitors',
    label: 'Competitors',
    shortLabel: 'Competitors',
    description: 'Niche benchmarks & 2x viral outliers',
    accent: '#8B5CF6',
    accentBg: 'rgba(139, 92, 246, 0.14)',
    iconName: 'radar',
    shortcutKey: '3',
  },
  'swipe-vault': {
    id: 'swipe-vault',
    label: 'Swipe Vault',
    shortLabel: 'Swipe',
    description: 'Agent-Reach URL capture & remixes',
    accent: '#06B6D4',
    accentBg: 'rgba(6, 182, 212, 0.14)',
    iconName: 'bookmark',
    shortcutKey: '4',
  },
  ideas: {
    id: 'ideas',
    label: 'Reel Ideas',
    shortLabel: 'Ideas',
    description: 'Scored concepts grounded in DNA',
    accent: '#EAB308',
    accentBg: 'rgba(234, 179, 8, 0.14)',
    iconName: 'lightbulb',
    shortcutKey: '5',
  },
  scripts: {
    id: 'scripts',
    label: 'Script Studio',
    shortLabel: 'Scripts',
    description: 'Hooks, retention body & pacing timer',
    accent: '#6366F1',
    accentBg: 'rgba(99, 102, 241, 0.14)',
    iconName: 'clapperboard',
    shortcutKey: '6',
  },
  drafts: {
    id: 'drafts',
    label: 'Drafts Pipeline',
    shortLabel: 'Drafts',
    description: 'Focused 3-stage flow & production pipeline',
    accent: '#10B981',
    accentBg: 'rgba(16, 185, 129, 0.14)',
    iconName: 'kanban',
    shortcutKey: '7',
  },
  'calendar-hooks': {
    id: 'calendar-hooks',
    label: 'Calendar & Hooks',
    shortLabel: 'Calendar',
    description: 'Posting cadence, hooks, CTAs & audio',
    accent: '#F43F5E',
    accentBg: 'rgba(244, 63, 94, 0.14)',
    iconName: 'calendar-days',
    shortcutKey: '8',
  },
};
