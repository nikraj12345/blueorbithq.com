import { Footprints, Globe, MessageCircle, PhoneCall, Share2, UserRoundPlus } from 'lucide-react';
import { LEAD_SOURCE } from '@/lib/constants';
import type { LeadSource } from '@/lib/types';
import { cn } from '@/lib/utils';

// Simple brand marks (lucide no longer ships brand logos).
function FacebookMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        d="M13.4 19v-5.5h1.85l.28-2.15H13.4V9.98c0-.62.17-1.04 1.06-1.04h1.13V7.02a15 15 0 0 0-1.65-.08c-1.64 0-2.76 1-2.76 2.83v1.58H9.33v2.15h1.85V19h2.22Z"
        fill="#fff"
      />
    </svg>
  );
}

function InstagramMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <linearGradient id="ig-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#FEDA75" />
          <stop offset="0.35" stopColor="#FA7E1E" />
          <stop offset="0.6" stopColor="#D62976" />
          <stop offset="1" stopColor="#4F5BD5" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="7" fill="url(#ig-grad)" />
      <rect x="6" y="6" width="12" height="12" rx="3.6" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.9" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="15.6" cy="8.4" r="0.9" fill="#fff" />
    </svg>
  );
}

export function SourceIcon({ source, className }: { source: LeadSource; className?: string }) {
  const cls = cn('size-4 shrink-0', className);
  switch (source) {
    case 'META_FACEBOOK':
      return <FacebookMark className={cls} />;
    case 'META_INSTAGRAM':
      return <InstagramMark className={cls} />;
    case 'META_WHATSAPP':
      return <MessageCircle className={cn(cls, 'text-[#25D366]')} />;
    case 'WEBSITE':
      return <Globe className={cn(cls, 'text-brand-700')} />;
    case 'WALK_IN':
      return <Footprints className={cn(cls, 'text-slate-500')} />;
    case 'REFERRAL':
      return <UserRoundPlus className={cn(cls, 'text-gold-600')} />;
    case 'DIRECT_CALL':
      return <PhoneCall className={cn(cls, 'text-teal-600')} />;
    default:
      return <Share2 className={cn(cls, 'text-slate-400')} />;
  }
}

export function SourceLabel({ source, short = true }: { source: LeadSource; short?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
      <SourceIcon source={source} />
      {short ? LEAD_SOURCE[source].short : LEAD_SOURCE[source].label}
    </span>
  );
}
