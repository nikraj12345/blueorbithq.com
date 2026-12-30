'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/form-controls';
import { Avatar, SegmentedTabs } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/constants';
import { chatKeys, usePeople, type Conversation } from './chat-api';
import { PeoplePicker } from './people-picker';

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export function NewChatDialog({
  open,
  onOpenChange,
  onOpened,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onOpened: (id: string) => void;
}) {
  const qc = useQueryClient();
  const people = usePeople(open);
  const [tab, setTab] = useState<'chat' | 'group'>('chat');
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  const start = useMutation({
    mutationFn: (userId?: string) =>
      userId
        ? api<{ id: string }>('/chat/direct', { method: 'POST', body: { userId } })
        : api<{ id: string }>('/chat/groups', { method: 'POST', body: { name, userIds: selected } }),
    onSuccess: async ({ id }) => {
      await qc.invalidateQueries({ queryKey: chatKeys.conversations });
      setName('');
      setSelected([]);
      setTab('chat');
      onOpenChange(false);
      onOpened(id);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New conversation" size="sm">
        <div className="space-y-3 overflow-y-auto px-6 py-4">
          <SegmentedTabs
            value={tab}
            onChange={(v) => setTab(v as 'chat' | 'group')}
            items={[
              { value: 'chat', label: 'Direct chat' },
              { value: 'group', label: 'New group' },
            ]}
          />
          {tab === 'group' && (
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name"
              maxLength={60}
            />
          )}
          <PeoplePicker
            people={people.data ?? []}
            selected={tab === 'group' ? selected : undefined}
            onPick={(id) => (tab === 'group' ? setSelected((s) => toggle(s, id)) : start.mutate(id))}
          />
        </div>
        {tab === 'group' && (
          <DialogFooter>
            <Button
              onClick={() => start.mutate(undefined)}
              loading={start.isPending}
              disabled={name.trim().length < 2 || selected.length === 0}
            >
              Create group ({selected.length})
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function GroupInfoDialog({
  conversation,
  open,
  onOpenChange,
  onLeft,
}: {
  conversation: Conversation;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onLeft: () => void;
}) {
  const me = useUser();
  const qc = useQueryClient();
  const people = usePeople(open);
  const [name, setName] = useState(conversation.name);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const base = `/chat/conversations/${conversation.id}`;
  const memberIds = new Set(conversation.members.map((m) => m.id));

  const run = useMutation({
    mutationFn: (job: () => Promise<unknown>) => job(),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.conversations }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = (userId: string, after?: () => void) => {
    const leaving = userId === me.id;
    const who = conversation.members.find((m) => m.id === userId)?.name;
    if (!window.confirm(leaving ? `Leave "${conversation.name}"?` : `Remove ${who} from the group?`)) return;
    run.mutate(() => api(`${base}/members/${userId}`, { method: 'DELETE' }), { onSuccess: after });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Group info" description={`${conversation.members.length} members`} size="sm">
        <div className="space-y-3 overflow-y-auto px-6 py-4">
          {conversation.isAdmin && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run.mutate(() => api(base, { method: 'PATCH', body: { name } }), {
                  onSuccess: () => toast.success('Group renamed'),
                });
              }}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                aria-label="Group name"
              />
              <Button type="submit" variant="secondary" disabled={name.trim() === conversation.name}>
                Save
              </Button>
            </form>
          )}

          {adding ? (
            <>
              <PeoplePicker
                people={(people.data ?? []).filter((p) => !memberIds.has(p.id))}
                selected={selected}
                onPick={(id) => setSelected((s) => toggle(s, id))}
              />
              <Button
                disabled={selected.length === 0}
                onClick={() =>
                  run.mutate(() => api(`${base}/members`, { method: 'POST', body: { userIds: selected } }), {
                    onSuccess: () => {
                      setSelected([]);
                      setAdding(false);
                    },
                  })
                }
              >
                Add {selected.length || ''}
              </Button>
            </>
          ) : (
            <ul>
              {conversation.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <Avatar name={m.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-slate-900">
                      {m.name}
                      {m.id === me.id && ' (you)'}
                    </span>
                    <span className="block text-[11.5px] text-slate-500">
                      {ROLE_LABEL[m.role]}
                      {m.isAdmin && ' · Group admin'}
                    </span>
                  </span>
                  {conversation.isAdmin && m.id !== me.id && (
                    <button
                      type="button"
                      onClick={() => remove(m.id)}
                      aria-label={`Remove ${m.name}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() =>
              remove(me.id, () => {
                onOpenChange(false);
                onLeft();
              })
            }
          >
            <LogOut /> Leave group
          </Button>
          {conversation.isAdmin && (
            <Button variant="secondary" onClick={() => setAdding((v) => !v)}>
              <UserPlus /> {adding ? 'Back to members' : 'Add people'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
