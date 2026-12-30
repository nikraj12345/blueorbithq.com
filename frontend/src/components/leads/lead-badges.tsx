import { Flame, Snowflake, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { LEAD_STATUS, TEMPERATURE } from '@/lib/constants';
import type { LeadStatus, LeadTemperature } from '@/lib/types';

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const s = LEAD_STATUS[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

export function TemperatureBadge({ value }: { value: LeadTemperature | null }) {
  if (!value) return null;
  const Icon = value === 'HOT' ? Flame : value === 'WARM' ? Sun : Snowflake;
  return (
    <Badge tone={TEMPERATURE[value].tone}>
      <Icon className="size-3" />
      {TEMPERATURE[value].label}
    </Badge>
  );
}
