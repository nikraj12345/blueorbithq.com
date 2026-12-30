'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCheck, Info, SendHorizontal } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Avatar, Spinner } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { GroupInfoDialog } from './chat-dialogs';
import { chatKeys, useMessages, type ChatMessage, type Conversation } from './chat-api';

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

function dayLabel(date: Date) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return day.format(date);
}

export function Thread({ conversation, onBack }: { conversation: Conversation; onBack: () => void }) {
  const me = useUser();
  const qc = useQueryClient();
  const query = useMessages(conversation.id);
  const [draft, setDraft] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastRead = useRef<string | null>(null);

  const messages: ChatMessage[] = [...(query.data?.pages ?? [])].reverse().flatMap((p) => p.items);
  const newest = messages.at(-1);
  const others = conversation.members.filter((m) => m.id !== me.id);
  const other = others[0];
  const closed = !conversation.isGroup && other && !other.isActive;

  // Sends run one after another (scope), so quick messages are all delivered, in order.
  const send = useMutation({
    scope: { id: `chat-${conversation.id}` },
    mutationFn: (body: string) =>
      api(`/chat/conversations/${conversation.id}/messages`, { method: 'POST', body: { body } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.all }),
    onError: (e, body) => {
      setDraft((d) => (d ? `${body}\n${d}` : body));
      toast.error(errorMessage(e));
    },
  });

  const submit = () => {
    if (!draft.trim()) return;
    atBottom.current = true;
    send.mutate(draft);
    setDraft('');
  };

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [newest?.id]);

  // Mark as read only while the chat is actually on screen.
  useEffect(() => {
    const mark = () => {
      if (document.hidden || !newest || newest.sender.id === me.id || lastRead.current === newest.id) return;
      lastRead.current = newest.id;
      api(`/chat/conversations/${conversation.id}/read`, { method: 'POST', body: { messageId: newest.id } })
        .then(() => qc.invalidateQueries({ queryKey: chatKeys.conversations }))
        .catch(() => (lastRead.current = null));
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [newest, conversation.id, me.id, qc]);

  const loadOlder = async () => {
    const el = scroller.current;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    atBottom.current = false;
    await query.fetchNextPage();
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - fromBottom;
    });
  };

  const readByAll = (m: ChatMessage) => others.every((o) => o.lastReadAt >= m.createdAt);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-[#E7EAF3] px-4 py-3">
        <button type="button" onClick={onBack} className="md:hidden" aria-label="Back to chats">
          <ArrowLeft className="size-5" />
        </button>
        <Avatar name={conversation.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-slate-900">{conversation.name}</p>
          <p className="truncate text-[11.5px] text-slate-500">
            {conversation.isGroup
              ? conversation.members.map((m) => (m.id === me.id ? 'You' : m.name.split(' ')[0])).join(', ')
              : other && ROLE_LABEL[other.role]}
          </p>
        </div>
        {conversation.isGroup && (
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Group info"
          >
            <Info className="size-[18px]" />
          </button>
        )}
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto bg-[#F8F9FC] px-4 py-3"
      >
        {query.isLoading && <Spinner />}
        {query.isError && (
          <p className="text-center text-[13px] text-rose-600">{errorMessage(query.error)}</p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => void loadOlder()}
            className="mx-auto mb-3 block text-[12px] font-semibold text-[#A8761B]"
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load earlier messages'}
          </button>
        )}
        {query.isSuccess && messages.length === 0 && (
          <p className="py-10 text-center text-[13px] text-slate-500">No messages yet. Say hello.</p>
        )}
        {messages.map((m, i) => {
          const mine = m.sender.id === me.id;
          const prev = messages[i - 1];
          const date = new Date(m.createdAt);
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== date.toDateString();
          const firstOfRun = newDay || prev?.sender.id !== m.sender.id;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <p className="my-3 text-center">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm">
                    {dayLabel(date)}
                  </span>
                </p>
              )}
              <div
                className={cn('flex', mine ? 'justify-end' : 'justify-start', firstOfRun ? 'mt-2.5' : 'mt-1')}
              >
                <div
                  className={cn(
                    'max-w-[80%] rounded-2xl px-3 py-2 text-[13.5px] sm:max-w-[65%]',
                    mine ? 'bg-[#0F1B3D] text-white' : 'border border-[#E7EAF3] bg-white text-slate-900',
                  )}
                >
                  {conversation.isGroup && !mine && firstOfRun && (
                    <p className="mb-0.5 text-[11.5px] font-semibold text-[#A8761B]">{m.sender.name}</p>
                  )}
                  <p className="[overflow-wrap:anywhere] break-words whitespace-pre-wrap">{m.body}</p>
                  <p
                    className={cn(
                      'mt-0.5 flex items-center justify-end gap-1 text-[10.5px]',
                      mine ? 'text-white/60' : 'text-slate-400',
                    )}
                  >
                    {time.format(date)}
                    {mine &&
                      (readByAll(m) ? (
                        <CheckCheck className="size-3.5 text-sky-400" aria-label="Read" />
                      ) : (
                        <Check className="size-3.5" aria-label="Sent" />
                      ))}
                  </p>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>

      {closed ? (
        <p className="border-t border-[#E7EAF3] p-4 text-center text-[13px] text-slate-500">
          This person’s account is no longer active.
        </p>
      ) : (
        <form
          className="flex items-end gap-2 border-t border-[#E7EAF3] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            rows={Math.min(4, draft.split('\n').length)}
            maxLength={4000}
            placeholder="Type a message"
            aria-label="Message"
            className="min-h-[42px] flex-1 resize-none rounded-xl border border-[#E7EAF3] bg-white px-3 py-2.5 text-[13.5px] outline-none focus:border-[#E0B04A]"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="flex size-[42px] shrink-0 items-center justify-center rounded-xl bg-[#E0B04A] text-[#0A1128] hover:bg-[#C89732] disabled:opacity-50"
            aria-label="Send"
          >
            <SendHorizontal className="size-[18px]" />
          </button>
        </form>
      )}

      {infoOpen && (
        <GroupInfoDialog conversation={conversation} open onOpenChange={setInfoOpen} onLeft={onBack} />
      )}
    </div>
  );
}
