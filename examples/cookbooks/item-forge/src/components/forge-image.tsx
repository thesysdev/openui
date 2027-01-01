"use client";

import { useState, type ReactNode } from "react";

export function ForgeImage(props: { src: string; alt: string; className?: string }): ReactNode {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="forge-missing" role="status">
        Model image no longer available
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={props.src} alt={props.alt} className={props.className} onError={() => setFailed(true)} />
  );
}
