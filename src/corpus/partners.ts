/**
 * Crosscourse corpus — partners and native reviewers.
 *
 * THERE IS NO CONVERSION SCORE AND NO MATCH PERCENTAGE ANYWHERE IN THIS
 * PRODUCT. A partner row carries declared attributes and nothing else: audience
 * the partner claims, categories they claim credibility in, the rails they can
 * actually be paid on, and any dispute the operator has recorded. A checklist
 * whose components are all visible is the only ranking aid Crosscourse offers.
 *
 * Deliberate holes, so the partner gate has something real to catch:
 *   - ja-JP has NO partner row at all.
 *   - ar-EG has exactly one partner and it is NOT contactable.
 * Every other locale in `markets.ts` has at least one contactable partner.
 */
import type { Partner, PartnerId, Reviewer, ReviewerId, TenantId } from "@/contracts";
import { asId, money } from "@/contracts";
import { declared, declaredAsOf, defaulted } from "./provenance";

export const TENANT_ID: TenantId = asId<"Tenant">("tnt_demo");

const pid = (v: string): PartnerId => asId<"Partner">(v);
const rid = (v: string): ReviewerId => asId<"Reviewer">(v);

export const PARTNERS: readonly Partner[] = Object.freeze<Partner[]>([
  {
    id: pid("ptr_bandeirante_br"),
    tenantId: TENANT_ID,
    name: "Bandeirante Cursos",
    locale: "pt-BR",
    roles: ["co_producer", "affiliate"],
    contactable: true,
    declaredAudience: 148_000,
    categoryCredibility: ["negotiation", "sales", "project management"],
    paymentRails: ["pix", "bank_transfer"],
    evidence: [
      declared("Audience figure stated by the partner in the intake call.", 1),
      declared("Category credibility self-asserted; two prior co-productions named."),
    ],
  },
  {
    id: pid("ptr_carioca_media_br"),
    tenantId: TENANT_ID,
    name: "Carioca Media Colectivo",
    locale: "pt-BR",
    roles: ["affiliate"],
    contactable: true,
    declaredAudience: 62_000,
    categoryCredibility: ["digital marketing", "photography"],
    paymentRails: ["pix"],
    disputeHistoryNote:
      "Coupon-stacking disagreement on a 2025 campaign; resolved by agreement, no chargebacks.",
    evidence: [declared("Audience figure stated by the partner; not verified.")],
  },
  {
    id: pid("ptr_editora_sul_br"),
    tenantId: TENANT_ID,
    name: "Editora Sul Digital",
    locale: "pt-BR",
    roles: ["rights_holder", "seller"],
    contactable: true,
    declaredAudience: 9_500,
    categoryCredibility: ["personal finance", "spreadsheet modelling"],
    paymentRails: ["pix", "bank_transfer"],
    evidence: [defaulted("No intake call yet; attributes carried from an inbound form.")],
  },
  {
    id: pid("ptr_altiplano_mx"),
    tenantId: TENANT_ID,
    name: "Altiplano Aprende",
    locale: "es-MX",
    roles: ["co_producer"],
    contactable: true,
    declaredAudience: 210_000,
    categoryCredibility: ["data analysis", "spreadsheet modelling", "DevOps"],
    paymentRails: ["spei", "card"],
    evidence: [
      declared("Largest declared audience in the corpus. Self-asserted, unverified."),
    ],
  },
  {
    id: pid("ptr_norte_afiliados_mx"),
    tenantId: TENANT_ID,
    name: "Norte Afiliados",
    locale: "es-MX",
    roles: ["affiliate"],
    contactable: true,
    declaredAudience: 44_000,
    categoryCredibility: ["personal finance"],
    paymentRails: ["spei"],
    disputeHistoryNote:
      "Two attribution disputes recorded in 2026 over last-click windows. Unresolved.",
    evidence: [declared("Attributes self-asserted; disputes recorded by the operator.")],
  },
  {
    id: pid("ptr_meseta_es"),
    tenantId: TENANT_ID,
    name: "Meseta Formacion",
    locale: "es-ES",
    roles: ["co_producer", "affiliate"],
    contactable: true,
    declaredAudience: 71_000,
    categoryCredibility: ["sales", "negotiation", "UX"],
    paymentRails: ["sepa_credit_transfer", "card"],
    evidence: [declared("Audience and categories stated in a signed intake form.")],
  },
  {
    id: pid("ptr_levante_rights_es"),
    tenantId: TENANT_ID,
    name: "Levante Rights Agency",
    locale: "es-ES",
    roles: ["rights_holder"],
    contactable: true,
    declaredAudience: 0,
    categoryCredibility: ["language learning"],
    paymentRails: ["sepa_credit_transfer"],
    evidence: [defaulted("Rights agency; audience is not a meaningful attribute here.")],
  },
  {
    id: pid("ptr_chaupal_in"),
    tenantId: TENANT_ID,
    name: "Chaupal Learning Network",
    locale: "hi-IN",
    roles: ["co_producer", "affiliate"],
    contactable: true,
    declaredAudience: 320_000,
    categoryCredibility: ["data analysis", "language learning"],
    paymentRails: ["upi", "bank_transfer"],
    evidence: [declared("Audience self-asserted. No finance-category credibility claimed.")],
  },
  {
    id: pid("ptr_sadak_studios_in"),
    tenantId: TENANT_ID,
    name: "Sadak Studios",
    locale: "hi-IN",
    roles: ["co_producer"],
    contactable: true,
    declaredAudience: 18_000,
    categoryCredibility: ["photography", "UX"],
    paymentRails: ["upi"],
    evidence: [declared("Production house rather than an audience owner.")],
  },
  {
    id: pid("ptr_nusantara_id"),
    tenantId: TENANT_ID,
    name: "Nusantara Kelas",
    locale: "id-ID",
    roles: ["co_producer", "affiliate"],
    contactable: true,
    declaredAudience: 96_000,
    categoryCredibility: ["digital marketing", "photography", "sales"],
    paymentRails: ["bank_transfer", "gopay"],
    evidence: [declared("Attributes stated in the intake call.")],
  },
  {
    id: pid("ptr_bogazici_egitim_tr"),
    tenantId: TENANT_ID,
    name: "Bogazici Egitim Atolyesi",
    locale: "tr-TR",
    roles: ["co_producer"],
    contactable: true,
    declaredAudience: 53_000,
    categoryCredibility: ["project management", "language learning"],
    paymentRails: ["bank_transfer", "papara"],
    evidence: [declared("Attributes self-asserted.")],
  },
  {
    id: pid("ptr_hexagone_fr"),
    tenantId: TENANT_ID,
    name: "Hexagone Savoir",
    locale: "fr-FR",
    roles: ["affiliate"],
    contactable: true,
    declaredAudience: 37_000,
    categoryCredibility: ["front-end frameworks", "UX"],
    paymentRails: ["sepa_credit_transfer"],
    evidence: [defaulted("Inbound form only; no call yet.")],
  },
  {
    id: pid("ptr_lernwerk_de"),
    tenantId: TENANT_ID,
    name: "Lernwerk Kollektiv",
    locale: "de-DE",
    roles: ["co_producer", "affiliate", "seller"],
    contactable: true,
    declaredAudience: 88_000,
    categoryCredibility: ["SaaS tools", "DevOps", "project management"],
    paymentRails: ["sepa_credit_transfer", "paypal"],
    evidence: [declared("Attributes stated in a signed intake form.")],
  },
  {
    /**
     * ar-EG's only partner, and the operator cannot reach them. This is the
     * softer of the two partner-gate holes: a row exists, but `contactable`
     * is false, so "we have someone in Egypt" is not true in any useful sense.
     */
    id: pid("ptr_nile_academy_eg"),
    tenantId: TENANT_ID,
    name: "Nile Academy Partners",
    locale: "ar-EG",
    roles: ["affiliate"],
    contactable: false,
    declaredAudience: 24_000,
    categoryCredibility: ["personal finance", "photography"],
    paymentRails: ["fawry"],
    disputeHistoryNote:
      "Last three outreach attempts unanswered since 2026-04. Treated as not contactable.",
    evidence: [
      declaredAsOf("2026-04-18", "Attributes stated in 2026; contact has since gone cold."),
    ],
  },
]);

export const PARTNER_BY_ID: ReadonlyMap<string, Partner> = new Map(PARTNERS.map((p) => [p.id, p]));

export const contactablePartnersInLocale = (locale: string): readonly Partner[] =>
  PARTNERS.filter((p) => p.locale === locale && p.contactable);

/**
 * Named native reviewers. A reviewer is NOT a partner: a sign-off is a human
 * quality gate, and the corpus deliberately provides no finance-credible
 * reviewer for hi-IN so the regulated-claims gate has a real blocked case.
 */
export const REVIEWERS: readonly Reviewer[] = Object.freeze<Reviewer[]>([
  {
    id: rid("rev_pt_br_almeida"),
    tenantId: TENANT_ID,
    name: "Beatriz Almeida",
    locale: "pt-BR",
    specialisms: ["negotiation", "sales", "business register"],
    hourlyRate: money(6500),
    slaDays: 4,
  },
  {
    id: rid("rev_pt_br_tavares"),
    tenantId: TENANT_ID,
    name: "Otavio Tavares",
    locale: "pt-BR",
    specialisms: ["personal finance", "regulated claims"],
    hourlyRate: money(9500),
    slaDays: 7,
  },
  {
    id: rid("rev_es_mx_bautista"),
    tenantId: TENANT_ID,
    name: "Ximena Bautista",
    locale: "es-MX",
    specialisms: ["data analysis", "technical register"],
    hourlyRate: money(5800),
    slaDays: 5,
  },
  {
    id: rid("rev_es_es_ferrer"),
    tenantId: TENANT_ID,
    name: "Nuria Ferrer",
    locale: "es-ES",
    specialisms: ["sales", "business register"],
    hourlyRate: money(7200),
    slaDays: 4,
  },
  {
    id: rid("rev_hi_in_deshpande"),
    tenantId: TENANT_ID,
    name: "Anaya Deshpande",
    locale: "hi-IN",
    /** Language quality only. NOT credentialed for regulated financial claims. */
    specialisms: ["language quality", "technical register"],
    hourlyRate: money(4200),
    slaDays: 6,
  },
  {
    id: rid("rev_id_id_wijaya"),
    tenantId: TENANT_ID,
    name: "Rangga Wijaya",
    locale: "id-ID",
    specialisms: ["digital marketing", "photography"],
    hourlyRate: money(3900),
    slaDays: 5,
  },
  {
    id: rid("rev_de_de_bruckner"),
    tenantId: TENANT_ID,
    name: "Katharina Bruckner",
    locale: "de-DE",
    specialisms: ["SaaS tools", "project management"],
    hourlyRate: money(8800),
    slaDays: 3,
  },
  {
    id: rid("rev_ja_jp_shirakawa"),
    tenantId: TENANT_ID,
    name: "Ren Shirakawa",
    locale: "ja-JP",
    specialisms: ["UX", "design"],
    hourlyRate: money(9900),
    slaDays: 6,
  },
]);

export const REVIEWER_BY_ID: ReadonlyMap<string, Reviewer> = new Map(REVIEWERS.map((r) => [r.id, r]));
