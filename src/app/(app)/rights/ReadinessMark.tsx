/**
 * The one place a readiness state turns into a mark on screen.
 *
 * Three states, three shapes, three words. "Not assessed" is never drawn as a
 * failure: gates are commit-only, so a prospect that has not been checked is
 * neither a pass nor a block, and colouring it red would tell an operator the
 * opposite of the truth.
 */
import { StatusDot, type Tone } from "@/components/ui";
import type { ReadinessState } from "@/composition/rights";

const COPY: Record<ReadinessState, { readonly tone: Tone; readonly label: string }> = {
  blocked: { tone: "bad", label: "Blocked" },
  ready: { tone: "good", label: "Ready" },
  not_assessed: { tone: "neutral", label: "Not assessed" },
};

export function ReadinessMark({ state }: { readonly state: ReadinessState }) {
  const { tone, label } = COPY[state];
  return <StatusDot tone={tone} label={label} />;
}

export const readinessLabel = (state: ReadinessState): string => COPY[state].label;
