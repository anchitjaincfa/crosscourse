/**
 * /rights/[editionId] — one edition's rights provenance.
 *
 * Five artifacts, kept apart on purpose because they are five different
 * questions:
 *   1. the licence-scope matrix   — right × territory × term × exclusivity
 *   2. the third-party manifest   — what is embedded, and is it cleared
 *   3. voice-cloning consent      — its own consent question, not a licence term
 *   4. compliance sign-off        — a named human's declaration, not an approval
 *   5. term expiry                — the calendar, which outlives the state field
 *
 * Everything on this page is a DECLARATION. Crosscourse does not adjudicate
 * chain of title, verify a licence, or tell anyone whether they may publish.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  EmptyState,
  GateList,
  KeyValue,
  Panel,
  Page,
  ProvenanceNote,
  Section,
  date,
  instant,
} from "@/components/ui";
import { RIGHT_LABEL, TIER_LABEL, TIER_REQUIRED_RIGHTS } from "@/contracts";
import { PROSPECT_NOT_ASSESSED_NOTE, loadEditionRights } from "@/composition/rights";
import { getAuthContext } from "@/server/auth/context";
import { AssetManifest } from "../AssetManifest";
import { Attachment } from "../Attachment";
import { DeclareRightForm } from "../DeclareRightForm";
import { LicenseMatrix } from "../LicenseMatrix";
import { ReadinessMark } from "../ReadinessMark";

export const dynamic = "force-dynamic";

export default async function EditionRightsPage({
  params,
}: {
  readonly params: Promise<{ readonly editionId: string }>;
}) {
  const { editionId } = await params;
  const ctx = await getAuthContext();
  const detail = await loadEditionRights(ctx, editionId);
  if (detail === null) notFound();

  const {
    edition,
    opportunity,
    course,
    territory,
    readiness,
    matrix,
    clearances,
    voice,
    gates,
    expiring,
    drift,
    territorySignoff,
    signoffs,
    assessed,
  } = detail;

  const requiredRights = TIER_REQUIRED_RIGHTS[edition.tier];

  return (
    <Page
      title={opportunity.title}
      subtitle={
        <>
          {course.title} · {course.instructor} · localized for{" "}
          <span className="font-mono">{opportunity.locale}</span>, licensed for territory{" "}
          <span className="font-mono">{territory}</span>.
        </>
      }
      breadcrumb={[
        { label: "Crosscourse", href: "/" },
        { label: "Rights", href: "/rights" },
        { label: String(edition.id) },
      ]}
      notice={<ScopeLabel kind="rights" />}
      actions={<ReadinessMark state={readiness.state} />}
    >
      <Panel title="What this edition is, and what that requires">
        <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
          <KeyValue
            rows={[
              { label: "Edition", value: <span className="font-mono">{String(edition.id)}</span> },
              { label: "Production tier", value: TIER_LABEL[edition.tier] },
              {
                label: "Rights this tier requires",
                value: requiredRights.map((r) => RIGHT_LABEL[r]).join(", "),
                note: "The tier is what determines the required set. An AI dub needs a synthetic-voice grant; a native re-record does not.",
              },
              {
                label: "Required rights granted",
                value: `${readiness.grantedCount} of ${readiness.requiredCount}`,
              },
            ]}
          />
          <KeyValue
            rows={[
              { label: "Pipeline stage", value: <span className="capitalize">{opportunity.stage}</span> },
              { label: "Edition status", value: <span className="capitalize">{edition.status.replace("_", " ")}</span> },
              { label: "Territory", value: <span className="font-mono">{territory}</span> },
              { label: "Resolved on", value: date(detail.evaluatedOn) },
            ]}
          />
        </div>
      </Panel>

      <Panel
        title="Rights and clearance gates"
        note="Boolean and blocking. Neither one feeds a score, and the other four gates are evaluated on their own surfaces."
      >
        {assessed ? (
          <GateList results={gates} stage="committed" />
        ) : (
          <p className="rounded border border-line px-3 py-2 text-[12px] text-ink-soft">
            {PROSPECT_NOT_ASSESSED_NOTE} The declarations below are still worth reading — knowing
            which grant you do not yet have is the point of looking before you commit.
          </p>
        )}
      </Panel>

      <Panel
        title="Licence scope"
        note="Right × territory × term × exclusivity. The blocking cell is the reason the gate blocks."
        flush
      >
        <LicenseMatrix rows={matrix} territory={territory} evaluatedOn={detail.evaluatedOn} />
      </Panel>

      <Panel
        title="Term expiry"
        note="A granted right whose term has ended is EXPIRED, whatever the state field says."
      >
        {readiness.expired === 0 && expiring.length === 0 ? (
          <p className="text-[12px] text-ink-soft">
            No declared term has ended, and none ends within the next 90 days.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {matrix
              .flatMap((row) => row.cells.filter((c) => c.effectiveState === "expired"))
              .map((cell) => (
                <li key={`expired-${cell.declarationId}`} className="rounded border border-bad bg-bad/5 px-3 py-1.5 text-[12px]">
                  <span className="font-semibold">{RIGHT_LABEL[cell.right]}</span> —{" "}
                  <span className="font-mono">{cell.territory}</span>, term ended{" "}
                  {date(cell.termTo)}.{" "}
                  {cell.declaredState === "granted"
                    ? "It is still declared granted; the calendar says otherwise."
                    : "Declared expired."}
                </li>
              ))}
            {expiring.map((cell) => (
              <li key={`soon-${cell.declarationId}`} className="rounded border border-warn px-3 py-1.5 text-[12px]">
                <span className="font-semibold">{RIGHT_LABEL[cell.right]}</span> —{" "}
                <span className="font-mono">{cell.territory}</span>, term ends {date(cell.termTo)} (
                {cell.daysToTermEnd} days).
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Third-party asset manifest"
        note="What is embedded in the source course, and whether a clearance decision exists for this edition."
        flush
      >
        <AssetManifest rows={clearances} />
      </Panel>

      {voice.required && (
        <Panel
          title="Voice-cloning consent"
          note="Recorded as its own artifact, separate from the licence, because it is its own consent question."
        >
          {voice.consent === undefined ? (
            <EmptyState
              title="No voice consent is recorded for this edition."
              detail="This production tier synthesises a voice, so a granted consent from the named subject is required. Nothing is on file: that is a missing declaration, not an implied yes."
            />
          ) : (
            <div className="flex flex-col gap-3">
              <KeyValue
                rows={[
                  { label: "Subject", value: voice.consent.subjectName },
                  {
                    label: "State",
                    value: (
                      <Badge tone={voice.state === "granted" ? "good" : voice.state === "refused" ? "bad" : "warn"}>
                        {String(voice.state).replace("_", " ")}
                      </Badge>
                    ),
                  },
                ]}
              />
              <Section heading="Scope of the consent">
                <p className="text-[12px]">{voice.consent.scopeNote}</p>
              </Section>
              <div>
                <Attachment attachment={voice.consent.attachment} />
                <ProvenanceNote provenance={voice.consent.provenance} />
              </div>
              {voice.blocking && (
                <p className="rounded border border-bad bg-bad/5 px-3 py-1.5 text-[12px]">
                  This tier requires a synthetic voice and consent is not granted. That is the
                  responsible cell for the rights gate on this edition.
                </p>
              )}
            </div>
          )}
        </Panel>
      )}

      <Panel
        title="Compliance sign-off"
        note="A named reviewer's declaration for this territory. It is not a regulatory approval and Crosscourse makes no legal determination."
      >
        {territorySignoff === undefined ? (
          <div className="flex flex-col gap-2">
            <EmptyState
              title={`No named reviewer has signed off for ${territory}.`}
              detail={
                detail.regulatedClaims
                  ? "This course is flagged as carrying regulated claims, so the compliance gate on the studio surface will block until a named reviewer signs off. An anonymous sign-off is not a sign-off."
                  : "This course is not flagged as carrying regulated claims, so no sign-off is required for it."
              }
            />
            {signoffs.length > 0 && (
              <p className="text-[12px] text-ink-soft">
                {signoffs.length} sign-off(s) exist for this edition in other territories.
              </p>
            )}
          </div>
        ) : (
          <KeyValue
            rows={[
              { label: "Reviewer", value: territorySignoff.reviewerName },
              { label: "Territory", value: <span className="font-mono">{territorySignoff.territory}</span> },
              { label: "Signed at", value: instant(territorySignoff.signedAt) },
              ...(territorySignoff.note === undefined
                ? []
                : [{ label: "Note", value: territorySignoff.note }]),
              {
                label: "What this is",
                value: "A declaration by a named human.",
                note: "Not a regulatory approval, and not advice.",
              },
            ]}
          />
        )}
      </Panel>

      <Panel
        title="Source version"
        note="Both versions are operator-entered. Crosscourse is not connected to any course platform."
      >
        <KeyValue
          rows={[
            { label: "Edition was cut from", value: <span className="font-mono">{drift.editionSourceVersion}</span> },
            { label: "Course is recorded at", value: <span className="font-mono">{drift.courseSourceVersion}</span> },
            {
              label: "Status",
              value: drift.drifted ? (
                <Link href="/rights/resync" className="text-accent underline">
                  Drifted — see the re-sync queue
                </Link>
              ) : (
                "In sync"
              ),
            },
          ]}
        />
      </Panel>

      <Panel
        title="Record a declaration"
        note="Metadata only. No document is uploaded here or anywhere in this product."
      >
        <DeclareRightForm
          editionId={String(edition.id)}
          territory={territory}
          requiredRights={requiredRights}
          defaultTermFrom={detail.evaluatedOn}
          defaultTermTo={addYears(detail.evaluatedOn, 3)}
          readOnly={!detail.writable}
        />
      </Panel>
    </Page>
  );
}

/** Three years is the corpus's usual grant length; it is only a form default. */
function addYears(iso: string, years: number): string {
  const year = Number(iso.slice(0, 4)) + years;
  return `${year}${iso.slice(4)}`;
}
