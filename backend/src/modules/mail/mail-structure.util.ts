import type { MessageStructureObject } from 'imapflow';

function structureFilename(node: MessageStructureObject): string | undefined {
  const fromDisp = node.dispositionParameters?.filename?.trim();
  if (fromDisp) return fromDisp;
  const fromType = node.parameters?.name?.trim();
  if (fromType) return fromType;
  return undefined;
}

/** True if IMAP BODYSTRUCTURE indicates at least one downloadable part. */
export function structureHasAttachments(root: MessageStructureObject | undefined): boolean {
  if (!root) return false;

  const visit = (node: MessageStructureObject, inAlternative: boolean): boolean => {
    const type = node.type?.toLowerCase() ?? '';
    const children = node.childNodes;

    if (children?.length) {
      const alt = type === 'multipart/alternative' || inAlternative;
      if (type === 'multipart/mixed' || type === 'multipart/related') {
        return children.some((c) => visit(c, false));
      }
      return children.some((c) => visit(c, alt));
    }

    const disp = node.disposition?.toLowerCase();
    const filename = structureFilename(node);
    const size = node.size ?? 0;

    if (disp === 'attachment' || filename) return size > 0 || !disp;
    if (disp === 'inline' && type.startsWith('image/')) return true;
    if (type === 'text/plain' || type === 'text/html') return false;
    if (type.startsWith('multipart/')) return false;
    return size > 0;
  };

  return visit(root, false);
}