/**
 * Workspace identity, role switching, and the read-only banner.
 *
 * Decision supported: an operator must always know WHICH workspace, WHICH role
 * projection, and WHETHER this deployment can write. Role is switched by a form
 * POST to a server action — never by client state — because the server is the
 * only place a role means anything. UI hiding is not authorization; switching
 * the selector here does not grant a capability, it asks the server for a
 * different context and the repositories re-filter.
 */
import { ROLES, ROLE_LABEL, REFUSAL_REASONS, type Role } from "@/contracts";

export interface TopBarProps {
  readonly workspaceName: string;
  readonly role: Role;
  readonly displayName?: string;
  /**
   * Server action receiving a `role` field. When omitted the role is rendered
   * as static text rather than as a control that cannot work.
   */
  readonly switchRoleAction?: (formData: FormData) => void | Promise<void>;
  /** False when no database is configured. Drives the persistent banner. */
  readonly writable?: boolean;
  readonly engineVersion?: string;
  readonly corpusVersion?: string;
}

export function TopBar({
  workspaceName,
  role,
  displayName,
  switchRoleAction,
  writable = true,
  engineVersion,
  corpusVersion,
}: TopBarProps) {
  return (
    <header className="border-b border-line bg-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[13px] font-semibold tracking-tight">Crosscourse</span>
          <span aria-hidden="true" className="text-line">/</span>
          <span className="truncate text-[13px] text-ink-soft">{workspaceName}</span>
        </div>

        <div className="ml-auto flex items-center gap-3">
          {(engineVersion !== undefined || corpusVersion !== undefined) && (
            <span className="hidden font-mono text-[11px] text-ink-soft sm:inline">
              {engineVersion !== undefined ? `engine ${engineVersion}` : ""}
              {engineVersion !== undefined && corpusVersion !== undefined ? " · " : ""}
              {corpusVersion !== undefined ? `corpus ${corpusVersion}` : ""}
            </span>
          )}
          <RoleSwitcher role={role} displayName={displayName} switchRoleAction={switchRoleAction} />
        </div>
      </div>
      {!writable && <ReadOnlyBanner />}
    </header>
  );
}

export function RoleSwitcher({
  role,
  displayName,
  switchRoleAction,
}: {
  readonly role: Role;
  readonly displayName?: string;
  readonly switchRoleAction?: (formData: FormData) => void | Promise<void>;
}) {
  if (switchRoleAction === undefined) {
    return (
      <span className="text-[12px] text-ink-soft">
        Viewing as <strong className="font-semibold text-ink">{ROLE_LABEL[role]}</strong>
        {displayName !== undefined ? ` · ${displayName}` : ""}
      </span>
    );
  }
  return (
    <form action={switchRoleAction} className="flex items-center gap-2">
      <label htmlFor="cc-role" className="text-[12px] text-ink-soft">
        Viewing as
      </label>
      <select
        id="cc-role"
        name="role"
        defaultValue={role}
        className="rounded border border-line bg-panel px-2 py-1 text-[12px] text-ink"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="rounded border border-line px-2 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent"
      >
        Switch
      </button>
    </form>
  );
}

/**
 * Persistent, not dismissible. A demo that looks writable and silently drops
 * writes is the failure this banner exists to prevent.
 */
export function ReadOnlyBanner() {
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-t border-line bg-accent-soft px-4 py-1.5 text-[12px] text-ink"
    >
      <span className="rounded-sm border border-accent px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-accent">
        Read-only
      </span>
      <span className="text-ink-soft">{REFUSAL_REASONS.READ_ONLY_DEMO}</span>
    </div>
  );
}
