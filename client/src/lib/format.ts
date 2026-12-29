export function formatCompactNumber(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return Math.round(n).toLocaleString();
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '0.0%';
  return `${n.toFixed(digits)}%`;
}

export function formatWatchTimeMs(ms: number | null | undefined): string {
  const n = Number(ms ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0.0s';
  return `${(n / 1000).toFixed(1)}s`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDataSourceLabel(source: string): string {
  switch (source) {
    case 'meta_api':
      return 'Meta API';
    case 'agent_reach':
      return 'Agent-Reach';
    case 'manual':
      return 'Manual';
    case 'demo':
      return 'Demo';
    default:
      return source;
  }
}

export function estimateSpokenDurationSec(text: string, wpm = 150): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.round((words / wpm) * 60));
}

export function getInitials(nameOrHandle: string): string {
  const clean = nameOrHandle.replace(/^@/, '').trim();
  if (!clean) return 'IG';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
