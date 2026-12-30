import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-[#e0b04a]/35 bg-gradient-to-br from-[#1a2c63] to-[#0f1b3d]',
        className,
      )}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#E0B04A"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3 21h18" />
        <path d="M5 21V7l7-4v18" />
        <path d="M19 21V11l-7-4" />
        <path d="M9 9v.01M9 13v.01M9 17v.01" />
      </svg>
    </div>
  );
}

export function Logo({ className, light = true }: { className?: string; light?: boolean }) {
  return (
    <div className={cn('flex items-center gap-[11px]', className)}>
      <LogoMark />
      <div className="leading-[1.2]">
        <div
          className={cn('text-[15px] font-bold tracking-[-0.01em]', light ? 'text-white' : 'text-brand-900')}
        >
          BlueOrbit <span className="text-gold-500">HQ</span>
        </div>
        <div
          className={cn(
            'mt-0.5 text-[9.5px] font-semibold tracking-[0.08em] uppercase',
            light ? 'text-[#9aa7c7]' : 'text-slate-500',
          )}
        >
          People · Performance · Growth
        </div>
      </div>
    </div>
  );
}
