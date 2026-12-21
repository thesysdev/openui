"use client";

import { type ReactNode, useState } from "react";
import styles from "./PricingToggle.module.css";

type Version = "new" | "old";

const OPTIONS: { value: Version; label: string }[] = [
  { value: "new", label: "New pricing" },
  { value: "old", label: "Old pricing" },
];

// Temporary: remove the toggle and OldPricing when the new pricing launches on January 5, 2027.
export function PricingToggle({
  newPricing,
  oldPricing,
}: {
  newPricing: ReactNode;
  oldPricing: ReactNode;
}) {
  const [version, setVersion] = useState<Version>("new");

  return (
    <>
      <div className={styles.bar}>
        <div className={styles.toggle} role="radiogroup" aria-label="Pricing version">
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={version === option.value}
              className={styles.option}
              onClick={() => setVersion(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {version === "old" ? (
          <p className={styles.notice} role="note">
            All customers will be moved to the new pricing on <strong>January 5, 2027</strong>.
          </p>
        ) : null}
      </div>
      {version === "new" ? newPricing : oldPricing}
    </>
  );
}
