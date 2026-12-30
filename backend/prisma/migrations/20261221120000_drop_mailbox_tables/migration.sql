-- Mail is fetched live from IMAP; no local message storage.
DROP TABLE IF EXISTS "mailbox_messages";
DROP TABLE IF EXISTS "mailbox_sync_state";
DROP TYPE IF EXISTS "MailboxMessageDirection";