import { BevelButton } from "@/app/(home)/components/Button/BevelButton";
import { PageHero } from "@/app/(home)/components/PageHero/PageHero";
import { Footer } from "@/app/(home)/sections/Footer/Footer";
import { createPageMetadata } from "@/lib/page-metadata";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import page from "./metadata";
import { groupOf, loadModels, type Model, PROVIDERS } from "./models-data";
import { FreeModelsTable, ModelsTable } from "./ModelsTable";
import styles from "./page.module.css";

export const metadata = createPageMetadata(page);

const PROVIDER_SECTIONS = [
  { group: "openai", title: "OpenAI" },
  { group: "anthropic", title: "Anthropic" },
  { group: "gemini", title: "Gemini" },
] as const;

export default async function GatewayModelsPage() {
  const models = await loadModels();

  return (
    <main className={styles.page}>
      <PageHero
        eyebrow="OpenUI Gateway"
        title="Models"
        subtitle="Models you can call through OpenUI Gateway."
        smallSubtitle
        actions={
          <BevelButton
            variant="secondary"
            href="/docs/gateway/models"
            label="View docs"
            badge={<ArrowRight size={16} weight="bold" />}
          />
        }
      />

      <div className={styles.content}>
        <section className={styles.section} id="free-models">
          <header className={styles.sectionHeader}>
            <h2>
              <a href="#free-models">Free models</a>
            </h2>
            <p>
              These models are promotionally free. Gateway does not charge for their tokens, but
              each request still uses an API call from your plan. Free models are rate limited, and
              each organization has a limited usage quota for them. Request data for free models may
              be used for training.
            </p>
            <p>
              They are meant only for trying out OpenUI. Read the{" "}
              <Link href="/docs/gateway/models#free-model-usage-guidelines">usage guidelines</Link>{" "}
              before you use them.
            </p>
          </header>
          <FreeModelsTable initialModels={models} />
        </section>

        {PROVIDER_SECTIONS.map((p) => (
          <section className={styles.section} key={p.group} id={p.group}>
            <header className={styles.sectionHeader}>
              <h2>
                <a href={`#${p.group}`}>{p.title}</a>
              </h2>
            </header>
            <ModelsTable group={p.group} preview={5} pageSize={15} initialModels={models} />
          </section>
        ))}

        <section className={styles.section} id="other-models">
          <header className={styles.sectionHeader}>
            <h2>
              <a href="#other-models">Other models</a>
            </h2>
            <p>
              OpenUI Gateway serves third-party models from providers other than OpenAI, Anthropic,
              and Google Gemini through OpenRouter. To require{" "}
              <a
                href="https://openrouter.ai/docs/guides/features/zdr"
                target="_blank"
                rel="noopener noreferrer"
              >
                Zero Data Retention (ZDR)
              </a>{" "}
              endpoints, select or exclude providers, or set other routing preferences, use the{" "}
              <Link href="/docs/gateway/models#provider-routing">
                <code>provider</code> object
              </Link>
              .
            </p>
          </header>
          <ModelsTable group="other" initialModels={models} />
        </section>

        {models ? <AllModelIds models={models} /> : null}
      </div>

      <Footer />
    </main>
  );
}

/**
 * Every model ID as plain text. The tables above show a few rows per provider until expanded; this
 * puts the whole list in the page's HTML, for scripts and coding agents that read the page without
 * running it.
 */
function AllModelIds({ models }: { models: Model[] }) {
  const groups = [
    { group: "free", title: "Free" },
    ...PROVIDERS.map((p) => ({ group: p.group, title: p.label })),
    { group: "other", title: "Other" },
  ].map(({ group, title }) => ({
    title,
    ids: models
      .filter((m) => groupOf(m) === group)
      .map((m) => m.id)
      .sort(),
  }));
  const count = groups.reduce((n, g) => n + g.ids.length, 0);

  return (
    <section className={styles.section} id="all-model-ids">
      <header className={styles.sectionHeader}>
        <h2>
          <a href="#all-model-ids">All model IDs</a>
        </h2>
        <p>
          Every ID you can pass as <code>model</code>, as plain text for scripts and coding agents.
        </p>
      </header>
      <details className={styles.allIds}>
        <summary>Show all {count} model IDs</summary>
        {groups.map((g) => (
          <div key={g.title}>
            <h3>{g.title}</h3>
            <ul>
              {g.ids.map((id) => (
                <li key={id}>
                  <code>{id}</code>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </details>
    </section>
  );
}
