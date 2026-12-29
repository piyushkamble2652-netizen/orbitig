import React from 'react';
import {
  BarChart3,
  Bookmark,
  CalendarDays,
  Clapperboard,
  Kanban,
  Lightbulb,
  Radar,
  Sparkles,
} from 'lucide-react';
import type { BranchIconName } from '@client/features/types';

export interface BranchIconProps {
  name: BranchIconName;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function BranchIcon({ name, size = 18, className, style }: BranchIconProps) {
  const props = { size, className, style, 'aria-hidden': true as const };
  switch (name) {
    case 'sparkles':
      return <Sparkles {...props} />;
    case 'bar-chart-3':
      return <BarChart3 {...props} />;
    case 'radar':
      return <Radar {...props} />;
    case 'bookmark':
      return <Bookmark {...props} />;
    case 'lightbulb':
      return <Lightbulb {...props} />;
    case 'clapperboard':
      return <Clapperboard {...props} />;
    case 'kanban':
      return <Kanban {...props} />;
    case 'calendar-days':
      return <CalendarDays {...props} />;
  }
}
