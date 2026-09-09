/**
 * Crosscourse corpus — third-party assets embedded in the source courses.
 *
 * This table is the reason the clearance gate exists. "The seller owns the
 * course" says nothing about the stock photo in slide 12, the lo-fi bed under
 * the intro, or the guest who appeared for eleven minutes under a personal
 * handshake. `sublicensable: "unknown"` is the common real case and is treated
 * as a decision the operator still owes, not as a yes.
 *
 * Some courses here are cleanly clearable; some are genuinely blocked. That is
 * deliberate — a gate with nothing to catch proves nothing.
 */
import type { CourseId, SourceAsset } from "@/contracts";
import { asId } from "@/contracts";

const cid = (v: string): CourseId => asId<"Course">(v);

const a = (
  id: string,
  courseId: string,
  kind: SourceAsset["kind"],
  description: string,
  sublicensable: SourceAsset["sublicensable"],
): SourceAsset => Object.freeze({ id, courseId: cid(courseId), kind, description, sublicensable });

export const SOURCE_ASSETS: readonly SourceAsset[] = Object.freeze<SourceAsset[]>([
  /* --- canonical course: cleanly clearable, all three sublicensable ------- */
  a("ast_neg_ess_01", "crs_negotiation_essentials", "stock_image", "Boardroom photography set, 34 slides, extended licence on file", "yes"),
  a("ast_neg_ess_02", "crs_negotiation_essentials", "music", "Instrumental intro bed, 12s, royalty-free with sublicence clause", "yes"),
  a("ast_neg_ess_03", "crs_negotiation_essentials", "font", "Display face used in slide titles, desktop + embedding licence", "yes"),

  /* --- negotiation advanced ---------------------------------------------- */
  a("ast_neg_adv_01", "crs_negotiation_advanced", "guest_appearance", "Guest closer interview, 22 min, personal handshake only", "unknown"),
  a("ast_neg_adv_02", "crs_negotiation_advanced", "stock_image", "Illustration pack, single-seat licence", "no"),

  /* --- financial modelling ----------------------------------------------- */
  a("ast_fin_mod_01", "crs_excel_financial_modelling", "dataset", "Anonymised SaaS operating model, built in-house", "yes"),
  a("ast_fin_mod_02", "crs_excel_financial_modelling", "dataset", "Public-company comparables extract, redistribution unclear", "unknown"),
  a("ast_fin_mod_03", "crs_excel_financial_modelling", "font", "Numeric-tabular face, web licence only", "no"),
  a("ast_fin_mod_04", "crs_excel_financial_modelling", "stock_image", "Chapter cover photography, extended licence", "yes"),

  /* --- sheets automation -------------------------------------------------- */
  a("ast_sheets_01", "crs_sheets_automation", "code_sample", "Automation snippets, MIT licensed, authored by instructor", "yes"),
  a("ast_sheets_02", "crs_sheets_automation", "music", "Section transition sting, library subscription", "unknown"),

  /* --- react patterns ------------------------------------------------------ */
  a("ast_react_01", "crs_react_patterns", "code_sample", "Reference app repository, MIT", "yes"),
  a("ast_react_02", "crs_react_patterns", "stock_image", "Architecture diagram set, commissioned work-for-hire", "yes"),
  a("ast_react_03", "crs_react_patterns", "font", "Monospace face used in code overlays, OFL", "yes"),
  a("ast_react_04", "crs_react_patterns", "guest_appearance", "Guest performance segment, 9 min, no written release", "unknown"),

  /* --- svelte --------------------------------------------------------------- */
  a("ast_svelte_01", "crs_svelte_from_scratch", "code_sample", "Course repository, MIT", "yes"),
  a("ast_svelte_02", "crs_svelte_from_scratch", "music", "Chiptune bed, non-transferable licence", "no"),

  /* --- gridpilot 2024 ------------------------------------------------------- */
  a("ast_grid_01", "crs_gridpilot_2024", "stock_image", "Product UI screen recordings of a third-party SaaS", "unknown"),
  a("ast_grid_02", "crs_gridpilot_2024", "font", "Vendor brand face appearing in captured UI", "no"),

  /* --- paid ads playbook: genuinely blocked -------------------------------- */
  a("ast_ads_01", "crs_paid_ads_playbook", "stock_image", "Ad creative swipe file collected from live campaigns", "no"),
  a("ast_ads_02", "crs_paid_ads_playbook", "dataset", "Client spend export, contractual confidentiality unresolved", "unknown"),
  a("ast_ads_03", "crs_paid_ads_playbook", "music", "Intro bed, royalty-free with sublicence clause", "yes"),
  a("ast_ads_04", "crs_paid_ads_playbook", "guest_appearance", "Agency owner interview, written release on file", "yes"),

  /* --- seo foundations ------------------------------------------------------ */
  a("ast_seo_01", "crs_seo_foundations", "dataset", "Keyword corpus assembled in-house", "yes"),
  a("ast_seo_02", "crs_seo_foundations", "stock_image", "Chapter covers, extended licence", "yes"),

  /* --- portrait lighting ---------------------------------------------------- */
  a("ast_portrait_01", "crs_portrait_lighting", "stock_image", "Model portfolio shots, model releases on file", "yes"),
  a("ast_portrait_02", "crs_portrait_lighting", "music", "Ambient bed, royalty-free with sublicence clause", "yes"),
  a("ast_portrait_03", "crs_portrait_lighting", "font", "Caption face, embedding licence on file", "yes"),

  /* --- landscape ------------------------------------------------------------ */
  a("ast_land_01", "crs_landscape_photo", "stock_image", "Location plates, photographer is the instructor", "yes"),
  a("ast_land_02", "crs_landscape_photo", "music", "Field-recording bed, licence terms not located", "unknown"),

  /* --- pm fundamentals ------------------------------------------------------ */
  a("ast_pm_01", "crs_pm_fundamentals", "dataset", "Worked project plans, authored in-house", "yes"),
  a("ast_pm_02", "crs_pm_fundamentals", "stock_image", "Slide photography, extended licence", "yes"),
  a("ast_pm_03", "crs_pm_fundamentals", "music", "Module intro bed, sublicence clause present", "yes"),

  /* --- agile delivery ------------------------------------------------------- */
  a("ast_agile_01", "crs_agile_delivery", "guest_appearance", "Two practitioner interviews, releases on file", "yes"),
  a("ast_agile_02", "crs_agile_delivery", "font", "Body face, desktop licence only", "unknown"),

  /* --- sql analytics -------------------------------------------------------- */
  a("ast_sql_01", "crs_sql_analytics", "dataset", "Synthetic retail warehouse, generated in-house", "yes"),
  a("ast_sql_02", "crs_sql_analytics", "code_sample", "Query pack, Apache-2.0", "yes"),
  a("ast_sql_03", "crs_sql_analytics", "music", "Chapter sting, royalty-free with sublicence clause", "yes"),
  a("ast_sql_04", "crs_sql_analytics", "stock_image", "Diagram set, commissioned work-for-hire", "yes"),

  /* --- python dataviz ------------------------------------------------------- */
  a("ast_pydv_01", "crs_python_dataviz", "dataset", "Public census extract, attribution required", "unknown"),
  a("ast_pydv_02", "crs_python_dataviz", "code_sample", "Notebook pack, BSD-3", "yes"),

  /* --- personal finance ----------------------------------------------------- */
  a("ast_pf_01", "crs_personal_finance_core", "dataset", "Budget templates, authored in-house", "yes"),
  a("ast_pf_02", "crs_personal_finance_core", "stock_image", "Lifestyle photography, extended licence", "yes"),
  a("ast_pf_03", "crs_personal_finance_core", "music", "Module bed, sublicence clause present", "yes"),

  /* --- retirement ----------------------------------------------------------- */
  a("ast_ret_01", "crs_retirement_planning", "dataset", "Projection workbook, authored in-house", "yes"),
  a("ast_ret_02", "crs_retirement_planning", "guest_appearance", "Adviser interview, release scope limited to English", "no"),

  /* --- language ------------------------------------------------------------- */
  a("ast_span_01", "crs_spanish_conversation", "music", "Regional guitar bed, performer release on file", "yes"),
  a("ast_span_02", "crs_spanish_conversation", "stock_image", "Scene photography, extended licence", "yes"),
  a("ast_beng_01", "crs_business_english", "guest_appearance", "Roleplay partners, releases on file", "yes"),
  a("ast_beng_02", "crs_business_english", "dataset", "Call transcript corpus, consent scope unclear", "unknown"),

  /* --- ux ------------------------------------------------------------------- */
  a("ast_uxr_01", "crs_ux_research", "dataset", "Interview guides, authored in-house", "yes"),
  a("ast_uxr_02", "crs_ux_research", "stock_image", "Slide photography, extended licence", "yes"),
  a("ast_dsys_01", "crs_design_systems", "font", "Variable face used throughout, OFL", "yes"),
  a("ast_dsys_02", "crs_design_systems", "stock_image", "Component screenshots from a third-party product", "unknown"),

  /* --- devops --------------------------------------------------------------- */
  a("ast_devops_01", "crs_devops_pipelines", "code_sample", "Pipeline definitions, Apache-2.0", "yes"),
  a("ast_devops_02", "crs_devops_pipelines", "stock_image", "Vendor console recordings", "unknown"),
  a("ast_k8s_01", "crs_k8s_ops", "code_sample", "Manifest pack, Apache-2.0", "yes"),
  a("ast_k8s_02", "crs_k8s_ops", "music", "Intro bed, licence terms not located", "unknown"),

  /* --- b2b sales: cleanly clearable ---------------------------------------- */
  a("ast_b2b_01", "crs_b2b_sales", "guest_appearance", "Two buyer-side interviews, worldwide releases on file", "yes"),
  a("ast_b2b_02", "crs_b2b_sales", "stock_image", "Slide photography, extended licence", "yes"),
  a("ast_b2b_03", "crs_b2b_sales", "music", "Module bed, sublicence clause present", "yes"),
]);

export const SOURCE_ASSET_BY_ID: ReadonlyMap<string, SourceAsset> = new Map(
  SOURCE_ASSETS.map((x) => [x.id, x]),
);

export const assetsForCourse = (courseId: string): readonly SourceAsset[] =>
  SOURCE_ASSETS.filter((x) => x.courseId === courseId);
