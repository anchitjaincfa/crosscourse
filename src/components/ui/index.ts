/**
 * The Crosscourse design system.
 *
 * An operator's console for money and rights decisions: dense tables, hairline
 * rules, hand-rolled SVG, no gradients and no decoration. Six Wave-2 agents
 * build their surfaces out of these primitives, so anything exported here is a
 * contract between them.
 */
export { AppShell, type AppShellProps } from "./AppShell";
export { SideNav, NAV_ITEMS, type NavItem } from "./SideNav";
export { TopBar, RoleSwitcher, ReadOnlyBanner, type TopBarProps } from "./TopBar";

export { Page, Panel, Section, Toolbar, EmptyState, SplitPane, type PageProps, type PanelProps, type Crumb } from "./Page";

export { DataTable, type Column, type DataTableProps } from "./DataTable";
export {
  Badge,
  Pill,
  StatusDot,
  KeyValue,
  Metric,
  MetricRow,
  type Tone,
  type KeyValueRow,
  type MetricProps,
} from "./Primitives";

export { GateList, type GateListProps } from "./GateList";
export { ForecastTriad, type ForecastTriadProps } from "./ForecastTriad";
export { IntervalBar, type IntervalBarProps } from "./IntervalBar";
export { EvidenceChip, type EvidenceChipProps } from "./EvidenceChip";
export { Tornado, type TornadoProps } from "./Tornado";
export { WaterfallBars, type WaterfallBarsProps } from "./WaterfallBars";
export { CashCurve, type CashCurveProps } from "./CashCurve";
export { Kanban, StageCard, type KanbanProps } from "./Kanban";
export { ProvenanceNote, RuleSourceNote, RefusalNotice } from "./Notes";

/** Formatting lives in exactly one place. Import it from here or from ./format. */
export * from "./format";
export * as fmt from "./format";

export {
  compareSortValues,
  directionalCompare,
  sortRows,
  nextSortState,
  ariaSort,
  type SortDirection,
  type SortState,
  type SortValue,
} from "./sort";

export {
  coord,
  makeScale,
  domainOf,
  barPath,
  intervalBarGeometry,
  tornadoGeometry,
  waterfallGeometry,
  cashCurveGeometry,
  DEFAULT_PADDING,
  type Padding,
  type IntervalBarGeometry,
  type TornadoGeometry,
  type TornadoRow,
  type WaterfallGeometry,
  type WaterfallStep,
  type CashCurveGeometry,
  type CashPoint,
} from "./chart-math";
