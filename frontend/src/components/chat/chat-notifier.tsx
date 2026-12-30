'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/lib/auth';
import { useConversations } from './chat-api';

/** Announces new chat messages: a toast inside the app, a desktop notification when the tab is hidden. */
export function ChatNotifier() {
  const user = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const { data } = useConversations();
  const seen = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    if (!data) return;
    const firstLoad = seen.current === null;
    seen.current ??= new Map();
    const open =
      pathname === '/chat' && !document.hidden ? new URLSearchParams(window.location.search).get('c') : null;

    for (const c of data) {
      const last = c.lastMessage;
      if (!last || seen.current.get(c.id) === last.id) continue;
      seen.current.set(c.id, last.id);
      if (firstLoad || last.sender.id === user.id || c.unread === 0 || c.id === open) continue;

      const title = c.isGroup ? `${last.sender.name} in ${c.name}` : last.sender.name;
      const body = last.body.length > 90 ? `${last.body.slice(0, 90)}…` : last.body;
      const show = () => router.push(`/chat?c=${c.id}`);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(title, { body, tag: c.id });
        n.onclick = () => {
          window.focus();
          show();
          n.close();
        };
      } else {
        toast(title, {
          id: c.id,
          duration: 6000,
          description: body,
          action: { label: 'Open', onClick: show },
        });
      }
    }
  }, [data, pathname, router, user.id]);

  return null;
}
