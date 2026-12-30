/** Normalize Message-ID / In-Reply-To for comparison (lowercase, no angle brackets). */
export function normMsgId(id: string | null | undefined): string | null {
  if (!id || typeof id !== 'string') return null;
  const t = id.trim().toLowerCase().replace(/^<|>$/g, '');
  return t || null;
}

export function wrapMsgId(id: string): string {
  const bare = id.replace(/^<|>$/g, '');
  return `<${bare}>`;
}

export function parseReferenceIds(references: string | string[] | null | undefined): string[] {
  if (!references) return [];
  const raw = Array.isArray(references) ? references.join(' ') : references;
  const matches = raw.match(/<[^>]+>/g) ?? [];
  const bare = raw.split(/\s+/).filter((t) => t.length > 0 && !t.startsWith('<'));
  const fromAngles = matches.map((m) => normMsgId(m)).filter((x): x is string => !!x);
  const fromBare = bare.map((m) => normMsgId(m)).filter((x): x is string => !!x);
  return [...new Set([...fromAngles, ...fromBare])];
}

export function normalizeSubject(subject: string): string {
  return subject.replace(/^(\s*(re|fwd?):\s*)+/gi, '').trim().toLowerCase();
}

/** Same thread topic for Re:/Fwd: replies when Message-IDs are missing. */
export function subjectsMatchThread(a: string, b: string): boolean {
  return normalizeSubject(a) === normalizeSubject(b);
}

export function collectThreadIdSet(parts: {
  messageId: string | null;
  inReplyTo: string | null;
  references: string | string[] | null | undefined;
}): Set<string> {
  const set = new Set<string>();
  const add = (id: string | null) => {
    if (id) set.add(id);
  };
  add(normMsgId(parts.messageId));
  add(normMsgId(parts.inReplyTo));
  for (const r of parseReferenceIds(parts.references)) add(r);
  return set;
}