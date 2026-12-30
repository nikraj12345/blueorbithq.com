'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Role } from '@/lib/types';

export interface Person {
  id: string;
  name: string;
  role: Role;
}

export interface ChatMember extends Person {
  isActive: boolean;
  isAdmin: boolean;
  lastReadAt: string;
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  sender: { id: string; name: string };
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  name: string;
  isAdmin: boolean;
  members: ChatMember[];
  lastMessage: ChatMessage | null;
  activityAt: string;
  unread: number;
}

export const chatKeys = {
  all: ['chat'] as const,
  conversations: ['chat', 'conversations'] as const,
  people: ['chat', 'people'] as const,
  messages: (id: string) => ['chat', 'messages', id] as const,
};

/** Polled everywhere in the app (also in background tabs) to drive badges and notifications. */
export const useConversations = () =>
  useQuery({
    queryKey: chatKeys.conversations,
    queryFn: () => api<Conversation[]>('/chat/conversations'),
    refetchInterval: 4000,
    refetchIntervalInBackground: true,
  });

export const useUnreadTotal = () => (useConversations().data ?? []).reduce((n, c) => n + c.unread, 0);

export const usePeople = (enabled: boolean) =>
  useQuery({ queryKey: chatKeys.people, queryFn: () => api<Person[]>('/chat/people'), enabled });

export const useMessages = (id: string) =>
  useInfiniteQuery({
    queryKey: chatKeys.messages(id),
    queryFn: ({ pageParam }) =>
      api<{ items: ChatMessage[]; nextCursor: string | null }>(`/chat/conversations/${id}/messages`, {
        query: { before: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 2500,
  });
