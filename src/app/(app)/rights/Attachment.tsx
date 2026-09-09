/**
 * An `AttachmentRef`: a label, an external link and a digest.
 *
 * THERE IS NO UPLOAD CONTROL ON ANY RIGHTS SURFACE. Crosscourse stores no
 * binaries and ingests none. The evidence lives wherever the operator keeps it;
 * this records that it exists, where it is, and — when a digest was recorded —
 * which bytes were seen. It does not fetch the document, and it certainly does
 * not verify a licence.
 */
import type { AttachmentRef } from "@/contracts";
import { instant, truncate } from "@/components/ui";

export function Attachment({ attachment }: { readonly attachment?: AttachmentRef }) {
  if (attachment === undefined) {
    return <span className="text-[11px] text-ink-soft">No evidence reference recorded.</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 text-[11px]">
      <a
        href={attachment.externalUrl}
        target="_blank"
        rel="noreferrer"
        className="text-accent underline decoration-dotted"
        title={attachment.externalUrl}
      >
        {attachment.label}
      </a>
      <span className="text-ink-soft">recorded {instant(attachment.recordedAt)}</span>
      {attachment.sha256 !== undefined ? (
        <span className="font-mono text-ink-soft" title={`SHA-256 ${attachment.sha256}`}>
          sha256 {truncate(attachment.sha256, 12)}
        </span>
      ) : (
        <span className="text-ink-soft">no digest recorded</span>
      )}
    </span>
  );
}
