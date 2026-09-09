import { ScopeLabel } from "@/components/ScopeLabel";
import { CORPUS_VERSION, ENGINE_VERSION } from "@/contracts";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-xs uppercase tracking-widest text-[var(--color-accent)]">Crosscourse</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        The rights-and-royalty operating system for localized course editions
      </h1>
      <p className="mt-4 text-[var(--color-ink-soft)] leading-relaxed">
        Reviews are not rights. Crosscourse decides what can legally be made, what is worth making,
        tracks production of it, and pays everyone correctly and verifiably.
      </p>
      <div className="mt-8">
        <ScopeLabel kind="simulated" />
      </div>
      <p className="mt-8 font-mono text-xs text-[var(--color-ink-soft)]">
        engine {ENGINE_VERSION} · corpus {CORPUS_VERSION}
      </p>
    </main>
  );
}
