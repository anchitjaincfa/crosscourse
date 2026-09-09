/**
 * The import action's state shape.
 *
 * It lives beside the action rather than inside it because a `"use server"`
 * module may only export async functions, and both the client console and the
 * action need this type and its empty value.
 *
 * Everything here is a plain number or string: the state crosses the server
 * boundary to a client component, so it carries no `Money`, no branded id and
 * no class instance.
 */
import type { RefusalReasonCode } from "@/contracts";

export interface ImportCounts {
  readonly received: number;
  readonly inserted: number;
  readonly duplicates: number;
  readonly matched: number;
  readonly variance: number;
  readonly unvalidated: number;
}

export interface ImportActionState {
  readonly ran: boolean;
  readonly sourceLabel: string;
  readonly fatal?: string;
  readonly parseFailures: readonly string[];
  /** What this file adds, computed against the ledger's existing six-part keys. */
  readonly preview: ImportCounts | null;
  readonly unresolvedReversals: number;
  readonly duplicateKeys: readonly string[];
  readonly refused: { readonly code: RefusalReasonCode; readonly detail?: string } | null;
  /** The repository's own summary. Null when the write was refused. */
  readonly written: ImportCounts | null;
}

export const EMPTY_IMPORT_STATE: ImportActionState = {
  ran: false,
  sourceLabel: "",
  parseFailures: [],
  preview: null,
  unresolvedReversals: 0,
  duplicateKeys: [],
  refused: null,
  written: null,
};
