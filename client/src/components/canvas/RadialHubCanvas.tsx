import React from 'react';
import type { BranchId, HubSummary } from '@shared/types';
import { SolarSystemCanvas } from './SolarSystemCanvas';

export interface RadialHubCanvasProps {
  hub: HubSummary;
  syncing: boolean;
  theme: 'dark' | 'light';
  focusedBranch: BranchId | null;
  onSync: () => void;
  onOpenBranch: (branchId: BranchId) => void;
  onPlugInAccount: () => void;
}

export function RadialHubCanvas(props: RadialHubCanvasProps) {
  return <SolarSystemCanvas {...props} />;
}
