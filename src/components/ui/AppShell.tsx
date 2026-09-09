/**
 * The console frame: fixed side navigation, a top bar, and one scroll region.
 *
 * Decision supported: dense operational reading. The page body never scrolls
 * horizontally — wide tables and charts scroll inside their own containers —
 * so a column that runs off the right edge is a table problem, not a lost page.
 */
import type { ReactNode } from "react";
import type { Role } from "@/contracts";
import { SideNav, type NavItem } from "./SideNav";
import { TopBar } from "./TopBar";

export interface AppShellProps {
  readonly workspaceName: string;
  readonly role: Role;
  readonly displayName?: string;
  readonly writable?: boolean;
  readonly switchRoleAction?: (formData: FormData) => void | Promise<void>;
  readonly navItems?: readonly NavItem[];
  readonly engineVersion?: string;
  readonly corpusVersion?: string;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

export function AppShell({
  workspaceName,
  role,
  displayName,
  writable = true,
  switchRoleAction,
  navItems,
  engineVersion,
  corpusVersion,
  footer,
  children,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-paper text-ink">
      <TopBar
        workspaceName={workspaceName}
        role={role}
        displayName={displayName}
        writable={writable}
        switchRoleAction={switchRoleAction}
        engineVersion={engineVersion}
        corpusVersion={corpusVersion}
      />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-52 shrink-0 border-r border-line bg-panel md:block">
          <SideNav items={navItems} />
          {footer !== undefined && (
            <div className="border-t border-line px-4 py-3 text-[11px] text-ink-soft">{footer}</div>
          )}
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
