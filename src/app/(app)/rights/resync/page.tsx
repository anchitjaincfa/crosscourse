/**
 * /rights/resync — source-version drift.
 *
 * The source course moved and the localized edition did not. That matters here
 * rather than in production tracking because a grant is a grant over a VERSION
 * of the work: once the source has changed underneath a localized edition, what
 * the operator has on file and what the learner is watching are no longer the
 * same thing.
 *
 * NO CONNECTOR IS CLAIMED. Both version strings are typed in by hand.
 * Crosscourse watches nothing and is connected to no platform; this queue
 * compares two manual records and says so on its face.
 */
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { EmptyState, Page, Panel } from "@/components/ui";
import { loadSourceDriftQueue } from "@/composition/rights";
import { getAuthContext } from "@/server/auth/context";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Source-version drift · Crosscourse",
  description: "Editions whose recorded source version differs from the course's.",
};

export default async function ResyncPage() {
  const ctx = await getAuthContext();
  const queue = await loadSourceDriftQueue(ctx);

  return (
    <Page
      title="Source-version drift"
      subtitle="Editions whose recorded source version no longer matches the course they were cut from. Re-syncing is production work; recording that it is needed is this queue."
      breadcrumb={[
        { label: "Crosscourse", href: "/" },
        { label: "Rights", href: "/rights" },
        { label: "Source drift" },
      ]}
      notice={
        <>
          <ScopeLabel kind="rights" />
          <p className="rounded border border-warn px-3 py-2 text-[12px] leading-5">
            <span className="font-semibold">Manual record. </span>
            {queue.note}
          </p>
        </>
      }
    >
      <Panel
        title="Drifted editions"
        note={`${queue.rows.length} drifted · ${queue.inSyncCount} in sync`}
        flush
      >
        {queue.rows.length === 0 ? (
          <div className="p-3">
            <EmptyState
              title="No edition has drifted from its source."
              detail="Every edition's recorded source version matches the version recorded against its course. Both numbers are entered by hand, so this says the records agree — not that the source has not changed."
            />
          </div>
        ) : (
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-[12px]">
              <caption className="border-b border-line px-3 py-2 text-left text-[11px] text-ink-soft">
                Recorded edition source version versus the course&apos;s current recorded source
                version.
              </caption>
              <thead>
                <tr className="text-ink-soft">
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Edition
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Locale
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Tier
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Cut from
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Course now at
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    Edition status
                  </th>
                </tr>
              </thead>
              <tbody>
                {queue.rows.map((row) => (
                  <tr key={row.editionId} className="border-b border-line bg-warn/5 last:border-b-0">
                    <th scope="row" className="px-3 py-1.5 text-left align-top font-normal">
                      <Link href={row.href} className="font-medium text-accent hover:underline">
                        {row.title}
                      </Link>
                      <p className="text-[11px] text-ink-soft">{row.courseTitle}</p>
                    </th>
                    <td className="px-3 py-1.5 align-top font-mono">{row.locale}</td>
                    <td className="px-3 py-1.5 align-top">{row.tierLabel}</td>
                    <td className="px-3 py-1.5 align-top font-mono">
                      {row.drift.editionSourceVersion}
                    </td>
                    <td className="px-3 py-1.5 align-top font-mono">
                      {row.drift.courseSourceVersion}
                    </td>
                    <td className="px-3 py-1.5 align-top capitalize">
                      {row.editionStatus.replace("_", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="What this queue does not do">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[12px] text-ink-soft">
          <li>It does not fetch, poll or subscribe to any course platform.</li>
          <li>It does not diff content: it compares two version strings an operator typed.</li>
          <li>
            It does not decide whether the existing grant still covers the new version. That is a
            question for the licence and for counsel, not for this product.
          </li>
        </ul>
      </Panel>
    </Page>
  );
}
