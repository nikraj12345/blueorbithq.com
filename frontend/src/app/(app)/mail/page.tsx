'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format, isToday, isYesterday } from 'date-fns';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  Inbox,
  Loader2,
  Mail,
  Paperclip,
  PenLine,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/form-controls';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { Pagination, Skeleton } from '@/components/ui/misc';
import { api, downloadFile, errorMessage } from '@/lib/api';
import {
  filesToMailAttachments,
  formatMailFileSize,
  MAIL_MAX_ATTACHMENTS,
  MAIL_MAX_FILE_BYTES,
  mergeMailFiles,
} from '@/lib/mail-files';
import { useUser } from '@/lib/auth';
import { formatDateTime, initials } from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useMailAccounts, useMailMessage, useMailMessages } from '@/lib/queries';
import {
  MAIL_PAGE_SIZE,
  type MailAttachmentMeta,
  type MailFolder,
  type MailListItem,
  type MailMessageDetail,
  type MailThreadItem,
} from '@/lib/types';
import { isIntegrationUnavailable } from '@/lib/integration-errors';
import { cn } from '@/lib/utils';

function formatMailListDate(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return format(d, 'h:mm a');
  if (isYesterday(d)) return 'Yesterday';
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy');
}

const MAIL_FOLDER_TABS: { id: MailFolder; label: string; icon: typeof Inbox }[] = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'SPAM', label: 'Spam', icon: ShieldAlert },
  { id: 'SENT', label: 'Sent', icon: Send },
];

function senderLabel(m: MailListItem, listFolder: MailFolder): string {
  const base = m.fromName?.trim() || m.fromEmail.split('@')[0] || m.fromEmail;
  if (listFolder === 'SENT' || m.direction === 'OUTBOUND') return `To: ${base}`;
  return base;
}

function threadMessages(detail: MailMessageDetail): MailThreadItem[] {
  if (detail.thread?.length) return detail.thread;
  return [
    {
      uid: detail.uid,
      folder: 'INBOX',
      direction: 'INBOUND',
      fromEmail: detail.fromEmail,
      fromName: detail.fromName,
      toAddresses: detail.toAddresses,
      subject: detail.subject,
      bodyText: detail.bodyText,
      bodyHtml: detail.bodyHtml,
      sentAt: detail.sentAt,
      messageId: detail.messageId,
      attachments: [],
    },
  ];
}

type ThreadAttachmentRef = { msg: MailThreadItem; att: MailAttachmentMeta };

function collectThreadAttachments(thread: MailThreadItem[]): ThreadAttachmentRef[] {
  const out: ThreadAttachmentRef[] = [];
  for (const msg of thread) {
    for (const att of msg.attachments ?? []) {
      out.push({ msg, att });
    }
  }
  return out;
}

/** Isolated document so marketing email CSS cannot restyle the CRM shell. */
function prepareEmailHtmlDocument(html: string): string {
  let fragment = html.trim();
  fragment = fragment.replace(/<head[\s\S]*?<\/head>/gi, '');
  fragment = fragment.replace(/<\/?html[^>]*>/gi, '');
  fragment = fragment.replace(/<\/?body[^>]*>/gi, '');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank" rel="noopener noreferrer"><style>
    html, body { margin: 0; padding: 0; background: #fff; }
    body { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12.5px; line-height: 1.55; color: #1e293b; word-break: break-word; overflow-wrap: anywhere; }
    img { max-width: 100% !important; height: auto !important; }
    table { max-width: 100% !important; }
    a { color: #2563eb; }
  </style></head><body>${fragment}</body></html>`;
}

function MailHtmlBody({ html }: { html: string }) {
  const srcDoc = useMemo(() => prepareEmailHtmlDocument(html), [html]);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const resizeFrame = () => {
    const el = iframeRef.current;
    const doc = el?.contentDocument;
    if (!el || !doc?.body) return;
    const h = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight);
    el.style.height = `${Math.min(h + 12, 4800)}px`;
  };

  useEffect(() => {
    resizeFrame();
  }, [srcDoc]);

  return (
    <iframe
      ref={iframeRef}
      title="Email content"
      sandbox="allow-same-origin"
      className="mt-1 block w-full min-h-16 max-w-full rounded-lg border border-[#EEF1F6] bg-white"
      srcDoc={srcDoc}
      onLoad={resizeFrame}
    />
  );
}

function MailAttachmentDownloadStrip({
  items,
  downloadingKey,
  onDownload,
}: {
  items: ThreadAttachmentRef[];
  downloadingKey: string | null;
  onDownload: (msg: MailThreadItem, att: MailAttachmentMeta) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto overscroll-x-contain px-1 pb-0.5 [scrollbar-width:thin]">
      {items.map(({ msg, att }) => {
        const key = `${msg.folder}-${msg.uid}-${att.index}`;
        const busy = downloadingKey === key;
        return (
          <button
            key={key}
            type="button"
            disabled={busy}
            title={att.filename}
            className="flex w-[min(200px,72vw)] shrink-0 flex-col gap-1.5 rounded-xl border border-[#E7EAF3] bg-white px-3 py-2.5 text-left shadow-sm transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-60"
            onClick={() => onDownload(msg, att)}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {busy ? (
                <Loader2 className="size-3.5 shrink-0 animate-spin text-[#64748B]" />
              ) : (
                <Paperclip className="size-3.5 shrink-0 text-[#64748B]" />
              )}
              <span className="truncate text-[11px] font-semibold text-[#1A2C63]">{att.filename}</span>
            </span>
            <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
              <span>{formatMailFileSize(att.size)}</span>
              <Download className="size-3.5 shrink-0 text-[#1A2C63] opacity-70" aria-hidden />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AttachmentFileList({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (index: number) => void;
}) {
  if (!files.length) return null;
  return (
    <div className="mt-2 flex gap-2 overflow-x-auto overscroll-x-contain pb-0.5 [scrollbar-width:thin]">
      {files.map((f, i) => (
        <div
          key={`${f.name}-${f.size}-${i}`}
          className="flex w-[min(200px,70vw)] shrink-0 items-center gap-1.5 rounded-lg border border-[#E7EAF3] bg-[#F8FAFC] px-2 py-1.5 text-[11px] text-[#334155]"
        >
          <Paperclip className="size-3 shrink-0 text-[#64748B]" />
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
          <span className="shrink-0 text-[#94A3B8]">{formatMailFileSize(f.size)}</span>
          <button
            type="button"
            className="shrink-0 rounded p-0.5 text-[#64748B] hover:bg-white"
            aria-label={`Remove ${f.name}`}
            onClick={() => onRemove(i)}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function MailAttachControl({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const pickFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const { files: next, added, errors } = mergeMailFiles(files, list);
    if (errors.length) errors.forEach((msg) => toast.error(msg));
    if (added > 0) {
      onChange(next);
      toast.success(added === 1 ? '1 file attached' : `${added} files attached`);
    } else if (!errors.length) {
      toast.message('No new files added');
    }
  };

  return (
    <div className="pt-1">
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          pickFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="h-9 gap-1.5 text-[11px]"
        onClick={() => inputRef.current?.click()}
      >
        <Paperclip className="size-3.5" />
        {files.length ? `Attachments (${files.length})` : 'Attach files'}
      </Button>
      <span className="mt-1.5 block text-[10px] text-[#94A3B8]">
        Up to {MAIL_MAX_ATTACHMENTS} files, {formatMailFileSize(MAIL_MAX_FILE_BYTES)} each
      </span>
      <AttachmentFileList files={files} onRemove={(i) => onChange(files.filter((_, j) => j !== i))} />
    </div>
  );
}

export default function MailPage() {
  return (
    <Suspense>
      <MailScreen />
    </Suspense>
  );
}

function MailScreen() {
  const user = useUser();
  const allowed = can.viewMailInbox(user.role);
  const {
    data: accountsData,
    isLoading: accountsLoading,
    isError: accountsError,
    error: accountsLoadError,
  } = useMailAccounts(allowed);

  const accounts = accountsData?.accounts ?? [];
  const [mailbox, setMailbox] = useState<string | undefined>();
  const activeEmail = mailbox ?? accounts[0]?.email;
  const [mailFolder, setMailFolder] = useState<MailFolder>('INBOX');
  const [page, setPage] = useState(1);
  const [selectedUid, setSelectedUid] = useState<number | undefined>();
  const [reply, setReply] = useState('');
  const [replyOpen, setReplyOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeFiles, setComposeFiles] = useState<File[]>([]);
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [search, setSearch] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [mobileShowRead, setMobileShowRead] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQ(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const { data: listData, isLoading: listLoading, isFetching } = useMailMessages(
    activeEmail,
    mailFolder,
    page,
    searchQ,
    allowed && !!activeEmail,
  );
  const { data: detail, isLoading: detailLoading } = useMailMessage(
    activeEmail,
    mailFolder,
    selectedUid,
  );

  const threadAttachmentRefs = useMemo(() => {
    if (!detail) return [];
    return collectThreadAttachments(threadMessages(detail));
  }, [detail]);

  const qc = useQueryClient();

  const refreshInbox = async () => {
    if (!activeEmail) return;
    setRefreshing(true);
    try {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.mail }),
        qc.invalidateQueries({ queryKey: ['mail', 'messages', activeEmail, mailFolder] }),
        selectedUid
          ? qc.invalidateQueries({ queryKey: qk.mailMessage(activeEmail, mailFolder, selectedUid) })
          : Promise.resolve(),
      ]);
      toast.success('Loaded latest mail from server');
    } catch {
      toast.error('Could not refresh');
    } finally {
      setRefreshing(false);
    }
  };

  const replyMut = useMutation({
    mutationFn: async ({ body, files }: { body: string; files: File[] }) => {
      const attachments = files.length ? await filesToMailAttachments(files) : undefined;
      return api<{ ok: boolean; sentMessage: MailThreadItem; thread: MailThreadItem[] }>(
        `/mail/accounts/${encodeURIComponent(activeEmail!)}/messages/${selectedUid}/reply`,
        { method: 'POST', body: { body, attachments } },
      );
    },
    onSuccess: (data) => {
      toast.success('Reply sent');
      setReply('');
      setReplyOpen(false);
      setReplyFiles([]);
      if (activeEmail && selectedUid && data.thread?.length) {
        qc.setQueryData<MailMessageDetail>(qk.mailMessage(activeEmail, mailFolder, selectedUid), (prev) =>
          prev ? { ...prev, thread: data.thread } : prev,
        );
      }
    },
    onError: (e: Error) => toast.error(e.message || 'Could not send reply'),
  });

  const listItems = listData?.items ?? [];

  const selectedListItem = useMemo(
    () => listData?.items.find((m) => m.uid === selectedUid),
    [listData, selectedUid],
  );

  const totalPages = listData ? Math.max(1, Math.ceil(listData.total / MAIL_PAGE_SIZE)) : 1;

  const closeCompose = () => {
    setComposeOpen(false);
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setComposeFiles([]);
  };

  const openCompose = () => {
    setComposeOpen(true);
    setReplyOpen(false);
    setReply('');
    setSelectedUid(undefined);
    setMobileShowRead(true);
  };

  const pickMessage = (uid: number) => {
    setSelectedUid(uid);
    setReply('');
    setReplyOpen(false);
    setReplyFiles([]);
    closeCompose();
    setMobileShowRead(true);
  };

  const switchMailbox = (email: string) => {
    setMailbox(email);
    setPage(1);
    setSelectedUid(undefined);
    setReplyOpen(false);
    setReply('');
    closeCompose();
    setMobileShowRead(false);
  };

  const switchMailFolder = (folder: MailFolder) => {
    setMailFolder(folder);
    setPage(1);
    setSelectedUid(undefined);
    setReplyOpen(false);
    setReply('');
    setReplyFiles([]);
    closeCompose();
    setMobileShowRead(false);
  };

  const composeMut = useMutation({
    mutationFn: async () => {
      const attachments = composeFiles.length
        ? await filesToMailAttachments(composeFiles)
        : undefined;
      return api<{ ok: boolean; sentMessage: MailThreadItem }>(
        `/mail/accounts/${encodeURIComponent(activeEmail!)}/compose`,
        {
          method: 'POST',
          body: {
            to: composeTo.trim(),
            subject: composeSubject.trim(),
            body: composeBody,
            attachments,
          },
        },
      );
    },
    onSuccess: () => {
      toast.success(`Message sent to ${composeTo.trim()}`);
      closeCompose();
      setMobileShowRead(false);
      if (activeEmail) void qc.invalidateQueries({ queryKey: ['mail', 'messages', activeEmail, mailFolder] });
    },
    onError: (e: Error) => toast.error(e.message || 'Could not send message'),
  });

  const deleteMessageMut = useMutation({
    mutationFn: async ({ uid, folder }: { uid: number; folder: MailFolder }) =>
      api<{ ok: boolean }>(
        `/mail/accounts/${encodeURIComponent(activeEmail!)}/messages/${uid}`,
        { method: 'DELETE', query: { folder } },
      ),
    onSuccess: (_, vars) => {
      toast.success('Deleted from mailbox');
      if (activeEmail) {
        void qc.invalidateQueries({ queryKey: ['mail', 'messages', activeEmail, mailFolder] });
        void qc.invalidateQueries({ queryKey: qk.mail });
      }
      if (vars.folder === mailFolder && vars.uid === selectedUid) {
        setSelectedUid(undefined);
        setReplyOpen(false);
        setReply('');
        setReplyFiles([]);
        setMobileShowRead(false);
      } else if (activeEmail && selectedUid) {
        void qc.invalidateQueries({ queryKey: qk.mailMessage(activeEmail, mailFolder, selectedUid) });
      }
    },
    onError: (e: Error) => toast.error(e.message || 'Could not delete'),
  });

  const confirmDeleteMessage = (uid: number, folder: MailFolder) => {
    const where = folder === 'SENT' ? 'sent folder' : 'inbox';
    if (
      !window.confirm(
        `Delete this message from the mail server (${where})? It goes to Trash when your host provides one, otherwise it is removed permanently.`,
      )
    ) {
      return;
    }
    deleteMessageMut.mutate({ uid, folder });
  };

  if (!allowed) {
    return (
      <FeatureUnavailable
        code="403"
        icon={Mail}
        title="Mail inbox not available"
        description="Only the Super Admin can open company mail on this deployment."
      />
    );
  }

  if (accountsLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full rounded-[18px]" />
        <Skeleton className="h-[min(75vh,720px)] w-full rounded-[18px]" />
      </div>
    );
  }

  if (accountsError || !accounts.length) {
    const desc =
      accountsLoadError && isIntegrationUnavailable(accountsLoadError)
        ? errorMessage(accountsLoadError)
        : 'Set MAILBOX_ENABLED=yes and mailbox credentials on the API, then restart the service.';
    return (
      <FeatureUnavailable
        code="503"
        icon={Mail}
        title="Mail not available"
        description={
          accountsLoadError && !isIntegrationUnavailable(accountsLoadError)
            ? errorMessage(accountsLoadError)
            : desc
        }
      />
    );
  }

  const activeAccount = accounts.find((a) => a.email === activeEmail);

  const replyTo = detail?.fromEmail ?? selectedListItem?.fromEmail ?? 'sender';

  const downloadAttachment = (msg: MailThreadItem, att: MailAttachmentMeta) => {
    if (!activeEmail) return;
    const key = `${msg.folder}-${msg.uid}-${att.index}`;
    setDownloadingKey(key);
    void downloadFile(
      `/mail/accounts/${encodeURIComponent(activeEmail)}/messages/${msg.uid}/attachments/${att.index}`,
      { folder: msg.folder },
      att.filename,
    )
      .catch((e: Error) => toast.error(e.message || 'Download failed'))
      .finally(() => setDownloadingKey((k) => (k === key ? null : k)));
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Desktop page header — mobile uses app top bar + list toolbar */}
      <div className="mb-2 hidden shrink-0 flex-col gap-3 sm:mb-3 sm:flex sm:flex-row sm:items-end sm:justify-between lg:mb-3">
        <div>
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#0F172A] lg:text-[22px]">
            Company mail
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <Server className="size-3.5" />
            <span>{accountsData?.imapHost}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="gold" size="sm" disabled={!activeEmail} onClick={openCompose}>
            <PenLine className="size-4" />
            New message
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!activeEmail || refreshing || listLoading}
            onClick={() => void refreshInbox()}
          >
            <RefreshCw className={cn('size-4', (refreshing || isFetching) && 'animate-spin')} />
            Refresh inbox
          </Button>
        </div>
      </div>

      {activeAccount?.lastError && (
        <div className="flex shrink-0 items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <Box>
            <span className="font-semibold">Mail server issue on {activeAccount.email}</span>
            <span className="mt-0.5 block text-[12px] font-normal opacity-90">{activeAccount.lastError}</span>
          </Box>
        </div>
      )}

      {/* Main shell — fills remaining viewport; only the message list scrolls */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E7EAF3] bg-white shadow-[0_4px_24px_rgba(10,17,40,0.06)] lg:flex-row lg:rounded-[20px]">
        {/* Account rail — desktop only */}
        <aside
          className={cn(
            'hidden h-full min-h-0 w-[220px] shrink-0 flex-col overflow-hidden border-r border-[#E7EAF3] bg-gradient-to-b from-[#0F172A] to-[#1A2C63] lg:flex',
          )}
        >
          <div className="px-4 py-4">
            <div className="text-[10px] font-semibold tracking-wider text-white/50 uppercase">Mailboxes</div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-3 lg:flex-col lg:px-2 lg:pb-4">
            {accounts.map((a) => {
              const active = a.email === activeEmail;
              return (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => switchMailbox(a.email)}
                  className={cn(
                    'flex min-w-[160px] flex-col rounded-xl px-3 py-2.5 text-left transition-colors lg:min-w-0 lg:w-full',
                    active ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10',
                  )}
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold">
                    <Inbox className="size-4 shrink-0 opacity-80" />
                    {a.label}
                  </span>
                  <span className="mt-0.5 truncate pl-6 text-[11px] opacity-70">{a.email}</span>
                </button>
              );
            })}
          </nav>
          {/* <div className="mt-auto hidden border-t border-white/10 px-4 py-3 text-[11px] text-white/45 lg:block">
            {activeAccount?.messageCount != null
              ? `${activeAccount.messageCount.toLocaleString('en-IN')} on server`
              : 'Inbox size unknown'}
          </div> */}
        </aside>

        {/* Message list */}
        <section
          className={cn(
            'flex h-full min-h-0 w-full flex-col border-[#E7EAF3] lg:w-[min(380px,34%)] lg:border-r',
            mobileShowRead && 'hidden lg:flex',
          )}
        >
          <div className="shrink-0 border-b border-[#E7EAF3] bg-[#FAFBFD] px-3 py-2.5 sm:py-3">
            <div className="mb-2 flex gap-2 lg:hidden">
              {accounts.map((a) => {
                const active = a.email === activeEmail;
                return (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => switchMailbox(a.email)}
                    className={cn(
                      'min-h-[40px] flex-1 rounded-xl px-2 py-2 text-center text-[12px] font-semibold transition-colors',
                      active
                        ? 'bg-[#0F1B3D] text-white shadow-sm'
                        : 'border border-[#E7EAF3] bg-white text-[#334155]',
                    )}
                  >
                    <span className="block truncate">{a.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mb-2 flex gap-1 rounded-xl border border-[#E7EAF3] bg-white p-1">
              {MAIL_FOLDER_TABS.map(({ id, label, icon: Icon }) => {
                const active = mailFolder === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchMailFolder(id)}
                    className={cn(
                      'flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors',
                      active
                        ? 'bg-[#0F1B3D] text-white shadow-sm'
                        : 'text-[#64748B] hover:bg-[#F5F6FA]',
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#94A3B8]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    mailFolder === 'SENT'
                      ? 'Search all sent mail…'
                      : mailFolder === 'SPAM'
                        ? 'Search all spam…'
                        : 'Search all mail (subject, sender, body)…'
                  }
                  className="h-9 border-[#E7EAF3] bg-white pl-9 text-[16px] sm:text-[12px]"
                />
              </div>
              <Button
                type="button"
                variant="gold"
                size="icon"
                className="size-9 shrink-0 lg:hidden"
                disabled={!activeEmail}
                aria-label="New message"
                onClick={openCompose}
              >
                <PenLine className="size-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="size-9 shrink-0 lg:hidden"
                disabled={!activeEmail || refreshing || listLoading}
                aria-label="Refresh inbox"
                onClick={() => void refreshInbox()}
              >
                <RefreshCw className={cn('size-4', (refreshing || isFetching) && 'animate-spin')} />
              </Button>
            </div>
            <div className="mt-2 flex items-center justify-between text-[10.5px] text-[#64748B]">
              <span>
                {listData ? (
                  <>
                    <strong className="text-[#0F172A]">{listData.items.length}</strong> of{' '}
                    <strong className="text-[#0F172A]">{listData.total.toLocaleString('en-IN')}</strong>
                    {searchQ ? ' matches' : ''}
                    {isFetching && ' · updating…'}
                  </>
                ) : (
                  'Loading…'
                )}
              </span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {listLoading && (
              <div className="space-y-2 p-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-[72px] rounded-xl" />
                ))}
              </div>
            )}
            {!listLoading && listItems.length === 0 && (
              <Box className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-[#F5F6FA] text-[#64748B]">
                  <Mail className="size-6" />
                </div>
                <p className="text-[13px] font-medium text-[#0F172A]">No messages here</p>
                <p className="text-[11px] text-[#64748B]">
                  {searchQ
                    ? 'No messages match — try different words'
                    : 'Tap Refresh inbox to load mail from cPanel'}
                </p>
              </Box>
            )}
            {listItems.map((m) => {
              const selected = selectedUid === m.uid;
              return (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => pickMessage(m.uid)}
                  className={cn(
                    'relative w-full border-b border-[#F1F3F8] px-3 py-3.5 text-left transition-colors active:bg-[#F1F3F8]',
                    selected
                      ? 'bg-[#FBF3DD]/70 before:absolute before:top-0 before:left-0 before:h-full before:w-[3px] before:bg-[#E0B04A]'
                      : 'hover:bg-[#F8FAFC]',
                  )}
                >
                  <div className="flex gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[11px] font-bold text-[#A8761B]">
                      {initials(senderLabel(m, mailFolder).replace(/^To:\s*/i, ''))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            'truncate text-[12px] text-[#0F172A]',
                            !selected && 'font-medium',
                            selected && 'font-semibold',
                          )}
                        >
                          {senderLabel(m, mailFolder)}
                        </span>
                        <span className="shrink-0 text-[10px] text-[#94A3B8]">
                          {formatMailListDate(m.sentAt)}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center gap-1">
                        {m.hasAttachments ? (
                          <Paperclip
                            className="size-3 shrink-0 text-[#64748B]"
                            aria-label="Has attachments"
                          />
                        ) : null}
                        <span className="truncate text-[11.5px] font-medium text-[#334155]">
                          {m.subject}
                        </span>
                      </div>
                      {m.preview.trim() ? (
                        <Box className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-[#64748B]">
                          {m.preview}
                        </Box>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {listData && listData.total > MAIL_PAGE_SIZE && (
            <Pagination
              page={page}
              totalPages={totalPages}
              total={listData.total}
              pageSize={MAIL_PAGE_SIZE}
              compact
              onPage={(p) => {
                setPage(p);
                setSelectedUid(undefined);
                setReplyOpen(false);
                setReply('');
                closeCompose();
                setMobileShowRead(false);
              }}
            />
          )}
        </section>

        {/* Reading pane */}
        <section
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#FDFDFE]',
            !mobileShowRead && 'hidden lg:flex',
            (mobileShowRead || composeOpen) &&
              'fixed inset-x-0 top-[52px] z-30 flex h-[calc(100dvh-52px-env(safe-area-inset-bottom)-4rem)] lg:static lg:z-auto lg:h-full',
          )}
        >
          {!selectedUid && !composeOpen && (
            <Box className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
              <div className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1A2C63] to-[#2563EB] text-white shadow-lg">
                <Mail className="size-8" />
              </div>
              <p className="text-[14px] font-semibold text-[#0F172A]">Select a conversation</p>
              <p className="max-w-sm text-[12px] text-[#64748B]">
                Choose a message to read, or start a new email from the active mailbox.
              </p>
              <Button type="button" variant="gold" size="sm" className="mt-1" onClick={openCompose}>
                <PenLine className="size-4" />
                New message
              </Button>
            </Box>
          )}

          {composeOpen && (
            <Box className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="shrink-0 border-b border-[#E7EAF3] bg-white px-3 py-3 sm:px-6">
                <button
                  type="button"
                  className="-ml-1 mb-2 flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold text-[#1A2C63] active:bg-[#F1F5F9] lg:hidden"
                  onClick={() => {
                    closeCompose();
                    setMobileShowRead(false);
                  }}
                >
                  <ArrowLeft className="size-5" />
                  Inbox
                </button>
                <Box className="flex items-start justify-between gap-3">
                  <Box>
                    <h2 className="text-[14px] font-semibold text-[#0F172A] sm:text-[15px]">New message</h2>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      From{' '}
                      <span className="font-medium text-[#334155]">
                        {activeAccount?.label} &lt;{activeEmail}&gt;
                      </span>
                    </p>
                  </Box>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={composeMut.isPending}
                    onClick={() => {
                      closeCompose();
                      setMobileShowRead(false);
                    }}
                  >
                    Cancel
                  </Button>
                </Box>
              </div>
              <Box className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:px-6 sm:py-4">
                <Box className="space-y-3 rounded-xl border border-[#E7EAF3] bg-white p-3 sm:p-4">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">To</span>
                    <Input
                      type="email"
                      value={composeTo}
                      onChange={(e) => setComposeTo(e.target.value)}
                      placeholder="name@company.com"
                      className="h-9 text-[16px] sm:text-[12px]"
                      autoFocus
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Subject</span>
                    <Input
                      value={composeSubject}
                      onChange={(e) => setComposeSubject(e.target.value)}
                      placeholder="Subject"
                      className="h-9 text-[16px] sm:text-[12px]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Message</span>
                    <Textarea
                      value={composeBody}
                      onChange={(e) => setComposeBody(e.target.value)}
                      rows={10}
                      placeholder="Write your message…"
                      className="min-h-[160px] resize-y text-[16px] sm:text-[12px]"
                    />
                  </label>
                  <MailAttachControl files={composeFiles} onChange={setComposeFiles} />
                </Box>
              </Box>
              <Box className="shrink-0 border-t border-[#E7EAF3] bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
                <Button
                  type="button"
                  variant="gold"
                  className="h-11 w-full sm:ml-auto sm:h-9 sm:w-auto"
                  disabled={
                    !composeTo.trim() ||
                    !composeSubject.trim() ||
                    (!composeBody.trim() && composeFiles.length === 0) ||
                    composeMut.isPending
                  }
                  onClick={() => composeMut.mutate()}
                >
                  {composeMut.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Send message
                </Button>
              </Box>
            </Box>
          )}

          {selectedUid && !composeOpen && detailLoading && (
            <Box className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 border-b border-[#E7EAF3] px-3 py-4 sm:px-6">
                <Skeleton className="mb-2 h-5 w-3/4 max-w-md" />
                {selectedListItem && (
                  <p className="truncate text-[12px] text-[#64748B]">
                    {senderLabel(selectedListItem, mailFolder)} · {selectedListItem.subject}
                  </p>
                )}
              </div>
              <Box className="flex flex-1 flex-col items-center justify-center gap-2">
                <Loader2 className="size-8 animate-spin text-[#1A2C63]" />
                <p className="text-[12px] text-[#64748B]">Loading message…</p>
              </Box>
            </Box>
          )}

          {selectedUid && !composeOpen && detail && !detailLoading && (
            <>
              <div className="sticky top-0 z-10 shrink-0 border-b border-[#E7EAF3] bg-white/95 px-3 py-3 backdrop-blur sm:px-6 sm:py-4">
                <button
                  type="button"
                  className="-ml-1 mb-2 flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold text-[#1A2C63] active:bg-[#F1F5F9] lg:hidden"
                  onClick={() => {
                    setMobileShowRead(false);
                    setReplyOpen(false);
                  }}
                >
                  <ArrowLeft className="size-5" />
                  Inbox
                </button>
                <Box className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                  <Box className="min-w-0 flex-1">
                    <h2 className="text-[14px] leading-snug font-semibold text-[#0F172A] sm:text-[15px]">
                      {detail.subject}
                    </h2>
                    {(detail.thread?.length ?? 0) > 1 && (
                      <Box className="mt-1.5 text-[11px] text-[#64748B]">
                        {detail.thread.length} messages in thread
                      </Box>
                    )}
                  </Box>
                  {!replyOpen && (
                    <Box className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row">
                      <Button
                        type="button"
                        variant="danger-ghost"
                        size="sm"
                        className="h-11 w-full sm:h-9 sm:w-auto"
                        disabled={deleteMessageMut.isPending}
                        onClick={() =>
                          confirmDeleteMessage(detail.uid, detail.listFolder ?? mailFolder)
                        }
                      >
                        {deleteMessageMut.isPending ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Trash2 className="size-4" />
                        )}
                        Delete
                      </Button>
                      {mailFolder === 'INBOX' && (
                        <Button
                          type="button"
                          variant="gold"
                          size="sm"
                          className="h-11 w-full sm:h-9 sm:w-auto"
                          onClick={() => setReplyOpen(true)}
                        >
                          <Send className="size-4" />
                          Reply
                        </Button>
                      )}
                    </Box>
                  )}
                </Box>
              </div>

              <Box className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-5">
                <Box className="flex flex-col gap-4">
                  {threadMessages(detail).map((msg, idx) => {
                    const outbound = msg.direction === 'OUTBOUND';
                    const fromLabel = outbound
                      ? 'You'
                      : msg.fromName?.trim() || msg.fromEmail;
                    return (
                      <Box
                        key={`${msg.folder}-${msg.uid}-${msg.messageId ?? idx}`}
                        className={cn(
                          'max-w-full overflow-hidden rounded-xl border bg-white p-2.5 shadow-sm sm:p-3',
                          outbound
                            ? 'border-[#BFDBFE] bg-[#F8FAFC]'
                            : 'border-[#E7EAF3]',
                          msg.uid === detail.uid &&
                            msg.folder === (detail.listFolder ?? mailFolder) &&
                            'ring-1 ring-[#E0B04A]/40',
                        )}
                      >
                        <Box className="mb-2 flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
                          <Box className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <Badge tone={outbound ? 'sky' : 'gold'} className="text-[10px]">
                              {outbound ? 'Sent' : 'Received'}
                            </Badge>
                            <span className="truncate text-[12px] font-semibold text-[#0F172A]">
                              {fromLabel}
                            </span>
                            {!outbound && msg.fromEmail && (
                              <span className="hidden truncate text-[10.5px] text-[#94A3B8] sm:inline">
                                &lt;{msg.fromEmail}&gt;
                              </span>
                            )}
                          </Box>
                          <Box className="flex shrink-0 items-center gap-1">
                            <span className="text-[10px] text-[#64748B] sm:text-[11px]">
                              {formatDateTime(msg.sentAt)}
                            </span>
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                              aria-label="Delete this message from mailbox"
                              disabled={deleteMessageMut.isPending}
                              onClick={() => confirmDeleteMessage(msg.uid, msg.folder)}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </Box>
                        </Box>
                        {msg.bodyHtml ? (
                          <MailHtmlBody html={msg.bodyHtml} />
                        ) : (
                          <Box className="whitespace-pre-wrap text-[12.5px] leading-[1.55] text-[#1E293B]">
                            {msg.bodyText || '(No message body)'}
                          </Box>
                        )}
                      </Box>
                    );
                  })}
                </Box>
              </Box>

              {threadAttachmentRefs.length > 0 && (
                <Box className="shrink-0 border-t border-[#E7EAF3] bg-[#FAFBFD] px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5">
                  <Box className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#334155]">
                    <Paperclip className="size-3.5 text-[#64748B]" />
                    Attachments ({threadAttachmentRefs.length})
                  </Box>
                  <MailAttachmentDownloadStrip
                    items={threadAttachmentRefs}
                    downloadingKey={downloadingKey}
                    onDownload={downloadAttachment}
                  />
                </Box>
              )}

              {replyOpen && mailFolder === 'INBOX' && (
                <Box className="shrink-0 border-t border-[#E7EAF3] bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 sm:pb-5">
                  <Box className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
                      Reply
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={replyMut.isPending}
                      onClick={() => {
                        setReplyOpen(false);
                        setReply('');
                        setReplyFiles([]);
                      }}
                    >
                      Cancel
                    </Button>
                  </Box>
                  <Box className="rounded-[14px] border border-[#E7EAF3] bg-[#FAFBFD] p-3 focus-within:border-[#E0B04A] focus-within:ring-2 focus-within:ring-[#FBF3DD]">
                    <Box className="mb-2 text-[11px] text-[#64748B]">
                      To <span className="font-medium text-[#0F172A]">{replyTo}</span>
                    </Box>
                    <Textarea
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      rows={5}
                      autoFocus
                      className="min-h-[120px] resize-y border-0 bg-transparent shadow-none focus:ring-0"
                      placeholder="Write your reply…"
                    />
                    <div className="mt-2 border-t border-[#EEF1F6] pt-2">
                      <MailAttachControl files={replyFiles} onChange={setReplyFiles} />
                    </div>
                    <Box className="mt-2 flex justify-stretch sm:justify-end">
                      <Button
                        type="button"
                        variant="gold"
                        className="h-11 w-full sm:h-9 sm:w-auto"
                        disabled={(!reply.trim() && replyFiles.length === 0) || replyMut.isPending}
                        onClick={() => replyMut.mutate({ body: reply, files: replyFiles })}
                      >
                        {replyMut.isPending ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Send className="size-4" />
                        )}
                        Send reply
                      </Button>
                    </Box>
                  </Box>
                </Box>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Box({
  className,
  children,
  dangerouslySetInnerHTML,
}: {
  className?: string;
  children?: ReactNode;
  dangerouslySetInnerHTML?: { __html: string };
}) {
  return (
    <div className={className} dangerouslySetInnerHTML={dangerouslySetInnerHTML}>
      {children}
    </div>
  );
}