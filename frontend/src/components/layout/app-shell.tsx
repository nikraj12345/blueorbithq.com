'use client';

import {
  BarChart3,
  Bell,
  Building2,
  ChevronsUpDown,
  ClipboardList,
  Contact,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageCircle,
  Plus,
  Search,
  UsersRound,
  X,
  Sparkles,
  Network,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useUnreadTotal } from '@/components/chat/chat-api';
import { ChatNotifier } from '@/components/chat/chat-notifier';
import { LeadFormDialog } from '@/components/leads/lead-form-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth, useUser } from '@/lib/auth';
import { CRM_NOUN } from '@/lib/brand';
import { ROLE_LABEL } from '@/lib/constants';
import { initials } from '@/lib/format';
import { can } from '@/lib/permissions';
import { useLeadCounts } from '@/lib/queries';
import type { Role } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DemoBanner } from './demo-banner';
import { Logo } from './logo';
import { QuickSearchDialog } from './quick-search-dialog';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  show: (r: Role) => boolean;
  badge?: 'open' | 'chat';
}

const NAV: { section?: string; items: NavItem[] }[] = [
  {
    section: 'MENU',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, show: () => true },
      { href: '/leads', label: 'Enquiries', icon: ClipboardList, show: can.viewLeads, badge: 'open' },
      { href: '/meta-ads', label: 'Meta Ads', icon: Megaphone, show: can.viewMetaAds },
      { href: '/ad-reports', label: 'Ad Reports', icon: BarChart3, show: can.viewMetaAds },
      { href: '/ai-insights', label: 'AI Insights', icon: Sparkles, show: can.viewMetaAds },
      { href: '/chat', label: 'Chat', icon: MessageCircle, show: () => true, badge: 'chat' },
      { href: '/properties', label: CRM_NOUN.mandates, icon: Building2, show: () => true },
      { href: '/customers', label: 'Clients', icon: Contact, show: () => true },
    ],
  },
  {
    section: 'MANAGE',
    items: [
      { href: '/mail', label: 'Mail', icon: Mail, show: can.viewMailInbox },
      { href: '/org-chart', label: 'Org Chart', icon: Network, show: can.viewOrgChart },
      { href: '/team', label: 'Team', icon: UsersRound, show: can.viewTeam },
      { href: '/settings/meta', label: 'Meta Lead Ads', icon: Megaphone, show: can.manageIntegrations },
      { href: '/audit', label: 'Audit log', icon: KeyRound, show: can.viewAudit },
    ],
  },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function useTopbarMeta(openCount?: number) {
  const pathname = usePathname();
  const user = useUser();
  const firstName = user.name.split(' ')[0];
  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  if (pathname === '/dashboard') {
    return {
      title: `${greeting()}, ${firstName}`,
      sub: `${today} · Consulting, recruitment & staffing pipeline`,
    };
  }
  if (pathname === '/leads') {
    return {
      title: 'Enquiries',
      sub: `${openCount ?? 0} open pipeline · use Won / All tabs for placed & lost`,
    };
  }
  if (pathname.startsWith('/leads/')) {
    return {
      title: 'Lead detail',
      sub: 'Full enquiry timeline, timing & Meta attribution',
    };
  }
  if (pathname === '/properties') {
    return {
      title: CRM_NOUN.mandates,
      sub: 'Shared open roles & staffing programs · pan-India delivery',
    };
  }
  if (pathname.startsWith('/properties/')) {
    return {
      title: 'Mandate detail',
      sub: 'Role profile, commercial terms & linked enquiries',
    };
  }
  if (pathname === '/customers' || pathname.startsWith('/customers/')) {
    return {
      title: 'Clients',
      sub: 'Hiring accounts, contract clients & linked enquiries',
    };
  }
  if (pathname === '/chat') {
    return { title: 'Chat', sub: 'Direct messages and groups for your team' };
  }
  if (pathname === '/team') {
    return {
      title: 'Team & permissions',
      sub: 'Reporting hierarchy, roles & Meta round-robin assignment',
    };
  }
  if (pathname === '/org-chart') {
    return { title: 'Org chart', sub: 'Who reports to whom, and what each role can do' };
  }
  if (pathname === '/ad-reports') {
    return { title: 'Ad Reports', sub: 'Trends, breakdowns, comparison and ad controls' };
  }
  if (pathname === '/ai-insights') {
    return { title: 'AI Insights', sub: 'What to improve in your running ads' };
  }
  if (pathname === '/meta-ads') {
    return {
      title: 'Meta Ads & Insights',
      sub: 'Running & completed ads, conversion insights and every lead instance',
    };
  }
  if (pathname === '/settings/meta') {
    return {
      title: 'Meta Lead Ads',
      sub: 'Webhook status, lead ingestion queue & round-robin rotation',
    };
  }
  if (pathname === '/audit') {
    return {
      title: 'Audit log',
      sub: 'Security trail of logins, assignments & record updates',
    };
  }
  if (pathname === '/mail') {
    return {
      title: 'Company mail',
      sub: 'Live inbox from cPanel · auto-refreshes every 3 minutes',
    };
  }
  return {
    title: 'BlueOrbit HQ',
    sub: `${today} · ${ROLE_LABEL[user.role]}`,
  };
}

/** Full-bleed tools with their own header — hide global search / New Lead bar */
function usesCompactTopbar(pathname: string) {
  return pathname === '/mail';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const counts = useLeadCounts(can.viewLeads(user.role));
  const meta = useTopbarMeta(counts.data?.open);
  const unread = useUnreadTotal();
  const compactTopbar = usesCompactTopbar(pathname);

  return (
    <div className="flex h-dvh max-h-dvh w-full overflow-hidden bg-[#F5F6FA]">
      {/* Desktop Sidebar */}
      <aside className="z-20 hidden h-full min-h-0 w-[248px] min-w-[248px] shrink-0 overflow-hidden bg-[#0A1128] lg:block">
        <Sidebar openCount={counts.data?.open} />
      </aside>

      {/* Mobile Sidebar Backdrop & Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0A1128]/50 backdrop-blur-[2px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="animate-fade-in fixed inset-y-0 left-0 z-60 flex h-full w-[248px] flex-col overflow-hidden bg-[#0A1128] shadow-[0_20px_50px_rgba(10,17,40,0.22)]">
            <Sidebar openCount={counts.data?.open} onNavigate={() => setSidebarOpen(false)} />
            <button
              className="absolute top-5 right-3 p-1.5 text-[#9AA7C7] hover:text-white"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close menu"
            >
              <X className="size-4" />
            </button>
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <DemoBanner />
        {/* Global topbar — hidden on mail (page has its own header); mobile menu-only strip there */}
        {compactTopbar ? (
          <header className="z-15 flex h-[52px] shrink-0 items-center gap-3 bg-[#F5F6FA]/95 px-4 backdrop-blur lg:hidden">
            <button
              className="flex size-[42px] shrink-0 items-center justify-center rounded-xl border border-[#E7EAF3] bg-white text-slate-900 hover:border-slate-300"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-[18px]" />
            </button>
            <span className="truncate text-[15px] font-semibold text-[#0F172A]">{meta.title}</span>
          </header>
        ) : (
          <header className="z-15 flex min-h-[70px] shrink-0 items-center justify-between gap-4 bg-[#F5F6FA]/95 px-4 py-3 backdrop-blur sm:px-7 lg:h-[84px] lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                className="flex size-[42px] shrink-0 items-center justify-center rounded-xl border border-[#E7EAF3] bg-white text-slate-900 hover:border-slate-300 lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="size-[18px]" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[20px] font-bold tracking-[-0.02em] text-[#0F172A] lg:text-[24px]">
                  {meta.title}
                </h1>
                <p className="truncate text-[12px] text-[#64748B] lg:text-[13px]">{meta.sub}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex size-[42px] items-center justify-center rounded-xl border border-[#E7EAF3] bg-white text-[#94A3B8] transition-colors hover:border-slate-300 sm:w-[260px] sm:justify-start sm:gap-2.5 sm:px-3 lg:w-[290px]"
              >
                <Search className="size-4 shrink-0" />
                <span className="hidden truncate text-[13px] sm:inline">Search leads, plots, customers…</span>
                <span className="ml-auto hidden rounded-[6px] bg-[#F5F6FA] px-[7px] py-[3px] text-[11px] font-medium text-[#64748B] sm:inline">
                  ⌘K
                </span>
              </button>

              <Link
                href="/chat"
                title={unread ? `${unread} unread messages` : 'Chat'}
                aria-label={unread ? `Chat, ${unread} unread` : 'Chat'}
                className="relative flex size-[42px] items-center justify-center rounded-xl border border-[#E7EAF3] bg-white text-[#0F172A] transition-colors hover:border-slate-300"
              >
                <MessageCircle className="size-[18px]" />
                {unread > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-[#16A34A] px-1 text-center text-[10.5px] leading-5 font-bold text-white">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </Link>

              {can.viewLeads(user.role) && (
                <button
                  type="button"
                  onClick={() => router.push('/leads?view=followUp')}
                  title="Follow-ups due today"
                  className="relative flex size-[42px] items-center justify-center rounded-xl border border-[#E7EAF3] bg-white text-[#0F172A] transition-colors hover:border-slate-300"
                >
                  <Bell className="size-[18px]" />
                </button>
              )}

              {can.viewLeads(user.role) && (
                <button
                  type="button"
                  onClick={() => setNewLeadOpen(true)}
                  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[#E0B04A] px-3 text-[13px] font-semibold text-[#0A1128] transition-colors hover:bg-[#C89732] active:scale-[0.99] sm:pr-[18px] sm:pl-[14px]"
                >
                  <Plus className="size-4 stroke-[2.4]" />
                  <span className="hidden sm:inline">New enquiry</span>
                </button>
              )}
            </div>
          </header>
        )}

        <main
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-[18px] px-4 pt-1 sm:px-7 lg:px-7',
            pathname === '/leads' || pathname === '/mail'
              ? cn(
                  'h-full min-h-0 overflow-hidden lg:pb-5',
                  pathname === '/mail'
                    ? 'gap-2 px-3 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-0 sm:px-7 lg:gap-[18px] lg:px-7 lg:pb-5 lg:pt-1'
                    : 'pb-4 lg:pb-5',
                )
              : 'overflow-y-auto pb-24 lg:pb-8',
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/10 bg-[#0A1128] px-1 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden"
      >
        {[
          { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
          { href: '/leads', label: 'Leads', icon: ClipboardList },
          { href: '/chat', label: 'Chat', icon: MessageCircle },
          { href: '/properties', label: 'Properties', icon: Building2 },
          { href: '/customers', label: 'Clients', icon: Contact },
        ].map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center gap-[3px] rounded-lg px-1 py-1.5 text-[10.5px] font-medium',
                active ? 'font-semibold text-[#E0B04A]' : 'text-[#9AA7C7]',
              )}
            >
              <item.icon className="size-[18px]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <ChatNotifier />
      <QuickSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      <LeadFormDialog open={newLeadOpen} onOpenChange={setNewLeadOpen} />
    </div>
  );
}

function Sidebar({ openCount, onNavigate }: { openCount?: number; onNavigate?: () => void }) {
  const user = useUser();
  const pathname = usePathname();
  const unread = useUnreadTotal();

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0A1128] text-white">
      <div className="min-h-0 flex-1 overflow-y-auto px-[14px] pt-5 pb-3">
        <div className="px-2 pb-[18px]">
          <Logo />
        </div>

        <nav className="space-y-4">
          {NAV.map((group, i) => {
            const items = group.items.filter((it) => it.show(user.role));
            if (items.length === 0) return null;
            return (
              <div key={i}>
                {group.section && (
                  <p className="px-3 pt-1.5 pb-2 text-[10px] font-semibold tracking-[0.08em] text-[#9AA7C7]/55 uppercase">
                    {group.section}
                  </p>
                )}
                <ul className="flex flex-col gap-0.5">
                  {items.map((it) => {
                    const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
                    const badge = it.badge === 'open' ? (openCount ?? 0) : it.badge === 'chat' ? unread : 0;
                    return (
                      <li key={it.href}>
                        <Link
                          href={it.href}
                          onClick={onNavigate}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-[10px] px-3 py-[9px] text-[13px] transition-colors',
                            active
                              ? 'bg-[#0F1B3D] font-semibold text-white shadow-[inset_3px_0_0_#E0B04A]'
                              : 'font-medium text-[#9AA7C7] hover:bg-white/5 hover:text-white',
                          )}
                        >
                          <it.icon
                            className={cn('size-[17px] shrink-0', active ? 'text-[#E0B04A]' : 'opacity-85')}
                          />
                          <span className="flex-1 truncate">{it.label}</span>
                          {badge > 0 && (
                            <span className="ml-auto rounded-full bg-[#E0B04A]/16 px-2 py-0.5 text-[11px] font-semibold text-[#E0B04A]">
                              {badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </div>

      <div className="shrink-0 border-t border-white/10 bg-[#0A1128] px-[14px] pt-3 pb-4">
        <div className="mb-3 rounded-[14px] border border-[#E0B04A]/20 bg-gradient-to-br from-[#162552] to-[#0D1736] p-[14px] shadow-[inset_0_1px_0_rgba(224,176,74,0.12)]">
          <div className="mb-1 text-[12.5px] font-semibold text-[#F0C96E]">Open mandates</div>
          <div className="mb-2.5 text-[11.5px] leading-[1.45] text-[#B8C4E0]">
            Browse all available plots, villas & commercial units across projects.
          </div>
          <Link
            href="/properties"
            onClick={onNavigate}
            className="block w-full rounded-lg border border-[#E0B04A]/35 bg-[#E0B04A] px-3 py-[7px] text-center text-[12px] font-semibold text-[#0A1128] transition-colors hover:bg-[#F0C96E]"
          >
            View inventory
          </Link>
        </div>

        <UserMenu />
      </div>
    </div>
  );
}

function UserMenu() {
  const user = useUser();
  const { logout } = useAuth();
  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-xl bg-[#0F1B3D] px-2.5 py-2 text-left ring-1 ring-white/8 transition-colors hover:bg-[#142447]">
          <span className="flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E0B04A] text-[12px] font-bold text-[#0A1128] ring-2 ring-[#0A1128]">
            {initials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-[#F8FAFC]">{user.name}</p>
            <p className="truncate text-[11px] text-[#9AA7C7]">{ROLE_LABEL[user.role]}</p>
          </div>
          <ChevronsUpDown className="size-4 shrink-0 text-[#9AA7C7]" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-56">
          <DropdownMenuLabel>
            <span className="block truncate text-slate-900">{user.name}</span>
            <span className="block truncate font-normal">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/change-password">
              <KeyRound /> Change password
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={() => void logout()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
