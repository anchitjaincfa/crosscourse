/**
 * /ledger/events/[eventId] — the settlement inspector.
 *
 * What this page is for: making a variance legible. It puts the reported
 * figures next to the full quoted waterfall — gross, platform fees off the
 * gross, affiliate on the NET, co-producers on the post-affiliate remainder,
 * producer residual — so a difference lands on a named line instead of hiding
 * inside one summary number.
 *
 * The page computes nothing itself. The quote comes from `@/engine/rules` via
 * the composition layer, the waterfall is read straight off that quote, and the
 * rule's own source and verification status are printed beside it. An
 * `unverified` or `inferred` rule says so on its face.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge, KeyValue, Page, Panel, RuleSourceNote, Section, StatusDot, WaterfallBars, fmt,
} from "@/components/ui";
import { ACCOUNT_LABEL, asId } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import {
  KIND_LABEL, KIND_MEANING, STATUS_LABEL, STATUS_MEANING, STATUS_TONE, loadEvent, reasonText,
} from "@/composition/ledger";
import { LedgerTabs } from "../../LedgerTabs";
import { NoLedgerAccess } from "../../NoLedgerAccess";
import { AttributionTable, StoredLinesTable } from "./InspectorTables";

export default async function EventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const ctx = await getAuthContext();
  const data = await loadEvent(ctx, asId<"LedgerEvent">(eventId));

  if (data === null) {
    if (ctx.role !== "operator") {
      return (
        <Page title="Event" breadcrumb={[{ label: "Ledger", href: "/ledger" }]}>
          <NoLedgerAccess role={ctx.role} />
        </Page>
      );
    }
    notFound();
  }

  const { event, reconciliation, journal, quoted, waterfall, attribution } = data;
  const isSale = event.kind === "sale_reported";
  const lines =
    event.kind === "sale_reported" ||
    event.kind === "refund_reported" ||
    event.kind === "chargeback_reported"
      ? event.lines
      : [];

  return (
    <Page
      title={`${KIND_LABEL[event.kind]} · ${fmt.instant(event.occurredAt)}`}
      subtitle={KIND_MEANING[event.kind]}
      breadcrumb={[
        { label: "Crosscourse" },
        { label: "Ledger", href: "/ledger" },
        { label: String(event.id) },
      ]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <LedgerTabs active="/ledger" />

      <Panel title="Event">
        <KeyValue
          columns={2}
          rows={[
            { label: "Event id", value: <span className="font-mono text-[11px]">{String(event.id)}</span> },
            { label: "Edition", value: data.editionLabel, note: String(event.editionId) },
            { label: "Occurred", value: fmt.instant(event.occurredAt) },
            { label: "Imported", value: fmt.instant(event.importedAt) },
            ...(event.kind === "sale_reported"
              ? [{ label: "Reported gross", value: fmt.money(event.gross), note: "Authoritative." }]
              : []),
            ...(event.kind === "reserve_held" || event.kind === "reserve_released"
              ? [
                  {
                    label: "Reported amount",
                    value: fmt.moneySigned(event.amount),
                    note: "A reserve reclassifies cash. It is not an expense and does not change contribution.",
                  },
                ]
              : []),
            ...(event.kind === "refund_reported" || event.kind === "chargeback_reported"
              ? [
                  {
                    label: "Reverses",
                    value: (
                      <Link
                        href={`/ledger/events/${String(event.reversesEventId)}`}
                        className="font-mono text-[11px] hover:text-accent hover:underline"
                      >
                        {String(event.reversesEventId)}
                      </Link>
                    ),
                    note:
                      data.reversedSale === null
                        ? "The original is not in scope, so this reversal could not be checked against stored lines."
                        : "Reverses the STORED original lines exactly. It is never recomputed under current rules.",
                  },
                ]
              : []),
          ]}
        />
      </Panel>

      <Panel
        title="Transaction key"
        note="All six components. transactionId alone is not a key — a platform restates a transaction under a new version, reports the same id on two accounts, and splits one order across lines."
      >
        <div className="flex flex-col gap-3">
          {event.keys.map((key, index) => (
            <KeyValue
              key={`${key.transactionId}-${index}`}
              columns={2}
              rows={[
                { label: "1 · Platform account", value: <span className="font-mono text-[11px]">{key.platformAccount}</span> },
                { label: "2 · Event type", value: <span className="font-mono text-[11px]">{key.eventType}</span> },
                { label: "3 · Transaction id", value: <span className="font-mono text-[11px]">{key.transactionId}</span> },
                { label: "4 · Transaction version", value: <span className="font-mono text-[11px]">{key.transactionVersion}</span> },
                { label: "5 · Currency", value: <span className="font-mono text-[11px]">{key.currency}</span> },
                { label: "6 · Line id", value: <span className="font-mono text-[11px]">{key.lineId}</span> },
              ]}
            />
          ))}
        </div>
      </Panel>

      <Panel flush title="Stored settlement lines" note="What the platform reported, stored exactly as reported.">
        <StoredLinesTable
          rows={lines.map((line, index) => ({
            key: `${line.code}-${index}`,
            kind: line.kind,
            code: line.code,
            ...(line.partyId === undefined ? {} : { partyId: line.partyId }),
            amount: line.amount,
          }))}
        />
      </Panel>

      {isSale && (
        <Panel
          title="Settlement quote"
          note="Fees off the gross, affiliate on the NET, co-producers on the post-affiliate remainder, producer takes the residual."
        >
          {waterfall === null || quoted === null ? (
            <div className="flex flex-col gap-2">
              <StatusDot tone="neutral" label="No quote for this sale" />
              <p className="max-w-3xl text-[12px] leading-5 text-ink-soft">
                {data.sourceRowAvailable
                  ? "No settlement rule is on file for this row's platform, countries, currency, payment method and date. Quoting fails closed rather than inventing platform behaviour, so there is no waterfall to draw. The import was accepted and the reported amounts stand."
                  : "The platform report behind this event is not retained in storage — a LedgerEvent carries no payment method, buyer country or platform — so the quote cannot be recomputed here. The reconciliation result recorded at import time is shown below."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <WaterfallBars
                gross={waterfall.gross}
                platformFees={waterfall.platformFees}
                affiliate={waterfall.affiliate}
                coProducers={waterfall.coProducers}
                producerResidual={waterfall.producerResidual}
                idPrefix={`wf-${String(event.id)}`}
              />
              <Section
                heading="Reported against quoted, line by line"
                description="The report states a gross and the operator's receipt. The rest of the quote is ours."
              >
                <AttributionTable
                  rows={attribution.map((line) => ({
                    key: line.key,
                    label: line.label,
                    ...(line.quoted === undefined ? {} : { quoted: line.quoted }),
                    ...(line.reported === undefined ? {} : { reported: line.reported }),
                    ...(line.difference === undefined ? {} : { difference: line.difference }),
                    unreported: line.unreported,
                  }))}
                />
              </Section>
              <Section heading="The rule that produced this quote">
                <RuleSourceNote source={quoted.rule.source} />
                <p className="mt-2 text-[11px] text-ink-soft">
                  Rule <span className="font-mono">{String(quoted.rule.id)}</span>, effective from{" "}
                  {fmt.date(quoted.rule.effectiveFrom)}
                  {quoted.rule.effectiveTo === undefined ? "" : ` until ${fmt.date(quoted.rule.effectiveTo)}`}.
                  Affiliate rate {fmt.percentFromPpm(quoted.rule.affiliateRatePpm)} of the net.
                </p>
              </Section>
            </div>
          )}
        </Panel>
      )}

      <Panel title="Reconciliation">
        {reconciliation === null ? (
          <p className="text-[12px] text-ink-soft">No reconciliation result recorded for this event.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <StatusDot
                tone={STATUS_TONE[reconciliation.status]}
                label={STATUS_LABEL[reconciliation.status]}
              />
              <Badge>{reconciliation.reasonCode}</Badge>
            </div>
            <p className="max-w-3xl text-[12px] leading-5 text-ink-soft">
              {STATUS_MEANING[reconciliation.status]}
            </p>
            <KeyValue
              columns={2}
              rows={[
                { label: "Reported", value: fmt.money(reconciliation.reportedNet), note: "Authoritative." },
                {
                  label: "Quoted",
                  value:
                    reconciliation.quotedNet === undefined
                      ? "not quoted"
                      : fmt.money(reconciliation.quotedNet),
                  note: "An opinion. It never replaces the reported amount.",
                },
                {
                  label: "Variance",
                  value:
                    reconciliation.variance === undefined
                      ? "—"
                      : fmt.moneySigned(reconciliation.variance),
                },
                { label: "Age", value: `${fmt.integer(reconciliation.ageDays)} days` },
                { label: "Reason", value: reasonText(reconciliation.reasonCode) },
              ]}
            />
            {reconciliation.note !== undefined && (
              <p className="max-w-3xl text-[11px] leading-4 text-ink-soft">{reconciliation.note}</p>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Journal" note="The operator's own books. Positive is a debit, negative a credit.">
        {journal === null ? (
          <p className="text-[12px] text-ink-soft">This event posts nothing.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-ink-soft">{String(journal.entry.id)}</span>
              {journal.balanced ? (
                <Badge tone="good">Balanced per currency</Badge>
              ) : (
                <Badge tone="bad">
                  Out of balance: {journal.imbalances.map((i) => `${i.currency} ${i.minor}`).join(", ")}
                </Badge>
              )}
            </div>
            <KeyValue
              rows={journal.entry.postings.map((posting, index) => ({
                label: `${index + 1}. ${ACCOUNT_LABEL[posting.account]}`,
                value: fmt.moneySigned(posting.amount),
                ...(posting.memo === undefined ? {} : { note: posting.memo }),
              }))}
            />
          </div>
        )}
      </Panel>
    </Page>
  );
}
