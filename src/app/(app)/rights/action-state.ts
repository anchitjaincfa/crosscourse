/**
 * The serializable result a rights server action hands back to its form.
 *
 * `outcome` is the repository's own `WriteOutcome`, carried verbatim so the
 * refusal reason code survives the round trip and `RefusalNotice` can render the
 * registry's words rather than a paraphrase. A write is never silently dropped.
 *
 * `error` is form validation — a malformed date, a missing field. It is
 * deliberately NOT a refusal reason code: inventing a code for "you typed the
 * date wrong" would pollute the one registry every gate and refusal shares.
 */
import type { WriteOutcome } from "@/contracts";

export interface RightsActionState {
  readonly action?: string;
  readonly outcome?: WriteOutcome<null>;
  readonly error?: string;
}

export const IDLE: RightsActionState = {};
