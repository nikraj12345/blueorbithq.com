'use client';

import { BellRing, MessageCircle, MessageSquarePlus, Search, UsersRound } from 'lucide-react';
import { Suspense, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { useConversations, type Conversation } from '@/components/chat/chat-api';
import { NewChatDialog } from '@/components/chat/chat-dialogs';
import { Thread } from '@/components/chat/thread';
import { Avatar, Spinner } from '@/components/ui/misc';
import { useUser } from '@/lib/auth';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const when = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? time.format(d) : date.format(d);
};

/** Offers desktop notifications until the browser has an answer. */
function DesktopAlerts() {
  const [asked, setAsked] = useState(false);
  const permission = useSyncExternalStore(
    () => () => {},
    () => ('Notification' in window ? Notification.permission : 'unsupported'),
    () => 'unsupported',
  );
  if (permission !== 'default' || asked) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void Notification.requestPermission().then((p) => {
          setAsked(true);
          if (p === 'granted') toast.success('Desktop alerts are on');
        });
      }}
      className="flex w-full items-center gap-2 border-b border-[#E7EAF3] bg-[#FBF3DD] px-4 py-2.5 text-left text-[12px] font-semibold text-[#8A6114]"
    >
      <BellRing className="size-4" /> Turn on desktop alerts for new messages
    </button>
  );
}

function ChatScreen() {
  const me = useUser();
  const [{ c: openId }, set] = useUrlState(['c'] as const);
  const { data, isLoading } = useConversations();
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const open = data?.find((c) => c.id === openId);
  const list = (data ?? []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const openChat = (id: string) => set({ c: id });

  const preview = (c: Conversation) => {
    const m = c.lastMessage;
    if (!m) return 'No messages yet';
    const who = m.sender.id === me.id ? 'You: ' : c.isGroup ? `${m.sender.name.split(' ')[0]}: ` : '';
    return who + m.body;
  };

  return (
    <div className="flex h-[calc(100dvh-170px)] overflow-hidden rounded-[18px] border border-[#E7EAF3] bg-white lg:h-[calc(100dvh-120px)]">
      <section
        className={cn(
          'w-full min-w-0 flex-col border-[#E7EAF3] md:flex md:w-[320px] md:border-r',
          openId ? 'hidden' : 'flex',
        )}
      >
        <div className="flex items-center gap-2 border-b border-[#E7EAF3] p-3">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search chats"
              className="h-10 w-full rounded-xl bg-[#F5F6FA] pr-3 pl-9 text-[13px] outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            aria-label="New chat or group"
            title="New chat or group"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#0F1B3D] text-white"
          >
            <MessageSquarePlus className="size-[18px]" />
          </button>
        </div>
        <DesktopAlerts />
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && (
            <li className="p-4">
              <Spinner />
            </li>
          )}
          {list.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => openChat(c.id)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50',
                  c.id === openId && 'bg-[#F1F3FA] hover:bg-[#F1F3FA]',
                )}
              >
                <span className="relative">
                  <Avatar name={c.name} size="lg" />
                  {c.isGroup && (
                    <span className="absolute -right-1 -bottom-1 rounded-full bg-white p-0.5">
                      <UsersRound className="size-3 text-slate-600" />
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-slate-900">{c.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{when(c.activityAt)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'truncate text-[12px]',
                        c.unread ? 'font-semibold text-slate-900' : 'text-slate-500',
                      )}
                    >
                      {preview(c)}
                    </span>
                    {c.unread > 0 && (
                      <span className="min-w-5 shrink-0 rounded-full bg-[#16A34A] px-1.5 text-center text-[11px] leading-5 font-bold text-white">
                        {c.unread > 99 ? '99+' : c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!isLoading && list.length === 0 && (
            <li className="px-6 py-10 text-center text-[13px] text-slate-500">
              {q ? 'No chats match' : 'No chats yet. Start one with the button above.'}
            </li>
          )}
        </ul>
      </section>

      <section className={cn('min-w-0 flex-1 flex-col md:flex', openId ? 'flex' : 'hidden')}>
        {open ? (
          <Thread key={open.id} conversation={open} onBack={() => set({ c: null })} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-slate-500">
            <MessageCircle className="size-10 text-slate-300" />
            <p className="text-[13px]">
              {openId && isLoading ? 'Opening…' : 'Pick a chat or start a new one'}
            </p>
            {openId && !isLoading && (
              <button
                type="button"
                className="text-[13px] font-semibold text-[#A8761B]"
                onClick={() => set({ c: null })}
              >
                Back to chats
              </button>
            )}
          </div>
        )}
      </section>

      <NewChatDialog open={newOpen} onOpenChange={setNewOpen} onOpened={openChat} />
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <ChatScreen />
    </Suspense>
  );
}
