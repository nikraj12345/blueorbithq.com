-- CreateEnum
CREATE TYPE "MailboxMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateTable
CREATE TABLE "mailbox_messages" (
    "id" UUID NOT NULL,
    "mailbox_email" TEXT NOT NULL,
    "imap_uid" INTEGER,
    "direction" "MailboxMessageDirection" NOT NULL DEFAULT 'INBOUND',
    "message_id" TEXT,
    "thread_key" TEXT NOT NULL,
    "from_email" TEXT NOT NULL,
    "from_name" TEXT,
    "to_addresses" JSONB NOT NULL DEFAULT '[]',
    "cc_addresses" JSONB NOT NULL DEFAULT '[]',
    "subject" TEXT NOT NULL DEFAULT '',
    "body_text" TEXT,
    "body_html" TEXT,
    "in_reply_to" TEXT,
    "references_header" TEXT,
    "sent_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mailbox_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailbox_sync_state" (
    "mailbox_email" TEXT NOT NULL,
    "last_sync_at" TIMESTAMP(3),
    "last_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_sync_state_pkey" PRIMARY KEY ("mailbox_email")
);

-- CreateIndex
CREATE INDEX "mailbox_messages_mailbox_email_sent_at_idx" ON "mailbox_messages"("mailbox_email", "sent_at" DESC);

-- CreateIndex
CREATE INDEX "mailbox_messages_thread_key_idx" ON "mailbox_messages"("thread_key");

-- CreateIndex
CREATE UNIQUE INDEX "mailbox_messages_mailbox_email_imap_uid_key" ON "mailbox_messages"("mailbox_email", "imap_uid");
