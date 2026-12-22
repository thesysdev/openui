import { ArrowUpRight, Check } from "lucide-react";
import { Fragment } from "react";
import { BevelButton } from "../../components/Button/BevelButton";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import plans from "../gateway/GatewayPlans.module.css";
import heroStyles from "../gateway/page.module.css";
import layout from "../gateway/sections.module.css";
import { FEATURES, PLANS, RATE_GROUPS, formatNumber, formatRate, type Plan } from "./new-pricing";
import styles from "./NewPricing.module.css";
import { PricingEstimator } from "./PricingEstimator";

function planPrice(plan: Plan) {
  if (plan.price === null) return "Custom";
  return `$${plan.price}`;
}

function planCadence(plan: Plan) {
  if (plan.price === null)
    return plan.fromPrice ? `From $${formatNumber(plan.fromPrice)}/mo` : null;
  if (plan.price === 0) return null;
  return plan.unit ? `per ${plan.unit} a month` : "a month";
}

function compareHeading(plan: Plan) {
  if (plan.price === null)
    return plan.fromPrice ? `${plan.name} · from $${formatNumber(plan.fromPrice)}` : plan.name;
  return `${plan.name} · $${plan.price}${plan.unit ? `/${plan.unit}` : ""}`;
}

function SectionHeader({ id, title, lead }: { id: string; title: string; lead?: string }) {
  return (
    <div className={styles.sectionHeader}>
      <h2 id={id} className={`${layout.heading} ${styles.heading}`}>
        {title}
      </h2>
      {lead ? <p className={`${layout.lead} ${styles.lead}`}>{lead}</p> : null}
    </div>
  );
}

function PlanCards() {
  return (
    <div className={plans.detailed}>
      <div className={`${layout.planGrid} ${plans.grid} ${styles.planGrid}`}>
        {PLANS.map((plan) => {
          const cadence = planCadence(plan);
          return (
            <article
              key={plan.id}
              className={`${layout.planCard} ${plans.card} ${styles.planCard} ${
                plan.recommended ? styles.recommended : ""
              }`}
              aria-labelledby={`plan-${plan.id}`}
            >
              <div className={`${layout.planHeader} ${plans.header}`}>
                <h3 id={`plan-${plan.id}`} className={layout.planName}>
                  {plan.name}
                  {plan.recommended ? <span className={styles.badge}>Recommended</span> : null}
                </h3>
                <span className={`${layout.planPrice} ${plans.price}`}>{planPrice(plan)}</span>
                <span className={plans.cadence} aria-hidden={cadence ? undefined : true}>
                  {cadence ?? "\u00a0"}
                </span>
                <p className={styles.fit}>{plan.fit}</p>
              </div>
              <ul className={plans.features}>
                <li className={plans.featureIntro}>
                  <span>{plan.base ? `Everything in ${plan.base}, and:` : "Includes"}</span>
                </li>
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check size={14} strokeWidth={1.05} aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className={plans.action}>
                <BevelButton
                  className={plans.cta}
                  href={plan.href}
                  external
                  variant={plan.recommended ? "primary" : "secondary"}
                  label={plan.cta}
                  badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
                />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function GroupRow({ title, note, sub }: { title: string; note?: string; sub?: boolean }) {
  return (
    <tr className={sub ? styles.subGroupRow : styles.groupRow}>
      <th colSpan={3} scope="colgroup">
        {title}
        {note ? <span className={styles.groupNote}>{note}</span> : null}
      </th>
    </tr>
  );
}

function UsageTable() {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>Usage</span>
            </th>
            <th scope="col">Free each month</th>
            <th scope="col">Then</th>
          </tr>
        </thead>
        <tbody>
          {RATE_GROUPS.map((group) => (
            <Fragment key={group.title ?? group.rates[0]?.key}>
              {group.title ? (
                <GroupRow title={group.title} note={group.note} sub={group.sub} />
              ) : null}
              {group.notes?.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  <td colSpan={2}>{row.text}</td>
                </tr>
              ))}
              {group.rates.map((rate) => (
                <tr key={rate.key}>
                  <th scope="row">
                    {rate.name}
                    {rate.note ? <span className={styles.groupNote}>{rate.note}</span> : null}
                  </th>
                  <td>{rate.freeLabel ?? formatNumber(rate.free)}</td>
                  <td>{formatRate(rate)}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CompareTable() {
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.compareTable}`}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>Feature</span>
            </th>
            {PLANS.map((plan) => (
              <th key={plan.id} scope="col">
                {compareHeading(plan)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FEATURES.map((feature) => (
            <tr key={feature.name}>
              <th scope="row">{feature.name}</th>
              {feature.values.map((value, i) => (
                <td key={PLANS[i].id}>
                  {value === true ? (
                    <>
                      <Check className={styles.check} size={16} aria-hidden="true" />
                      <span className={styles.srOnly}>Included</span>
                    </>
                  ) : value === false ? (
                    <>
                      <span className={styles.dash} aria-hidden="true">
                        —
                      </span>
                      <span className={styles.srOnly}>Not included</span>
                    </>
                  ) : (
                    value
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// New pricing, launching January 5, 2027.
export function NewPricing() {
  return (
    <>
      <div className={styles.hero}>
        <HeroSection
          align="left"
          title={
            <span className={heroStyles.titleBlock}>
              <span className={heroStyles.eyebrow}>Pricing</span>
              <span className={heroStyles.title}>
                Simple pricing
                <br />
                that scales with you.
              </span>
            </span>
          }
          subtitle={
            <span className={heroStyles.subtitle}>
              Start free, add your team on Pro, and pay usage rates that are the same on every plan.
            </span>
          }
          smallSubtitle
          tightDesktopSpacing={false}
          splitLockup
          flushInnerInlinePadding
          showCommand={false}
          showPreview={false}
          showPlaygroundButton={false}
          showGitHubBanner={false}
          showTagline={false}
        />
      </div>

      <section
        id="plans"
        className={`${layout.section} ${styles.section} ${styles.planSection}`}
        aria-label="Plans"
      >
        <PlanCards />
      </section>

      <section className={`${layout.section} ${styles.section}`} aria-labelledby="compare-title">
        <SectionHeader id="compare-title" title="Compare plans" />
        <CompareTable />
      </section>

      <section className={`${layout.section} ${styles.section}`} aria-labelledby="usage-title">
        <SectionHeader
          id="usage-title"
          title="Usage"
          lead="Every plan has the same rates and free amounts each month."
        />
        <UsageTable />
      </section>

      <section className={`${layout.section} ${styles.section}`} aria-labelledby="estimate-title">
        <SectionHeader
          id="estimate-title"
          title="Estimate your bill"
          lead="Start on the free plan. Pricing grows with you."
        />
        <PricingEstimator />
      </section>
    </>
  );
}
