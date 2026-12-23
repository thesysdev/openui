"use client";

import { defineArtifactRenderer, type ArtifactRendererControls } from "@openuidev/react-ui";
import { Box } from "lucide-react";
import type { ReactNode } from "react";
import { ForgeImage } from "./components/forge-image";
import { ForgeViewer } from "./components/forge-viewer";
import type { ForgeResult } from "./lib/forge-item";
import { isForgeSolid } from "./lib/solid";

function isForgeResult(value: unknown): value is ForgeResult {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return (
    typeof data.id === "string" && typeof data.name === "string" && Array.isArray(data.parts)
  );
}

function ForgeCard(props: ForgeResult & { controls: ArtifactRendererControls }): ReactNode {
  const { controls, ...item } = props;

  if (item.error) {
    return (
      <div className="forge-card forge-card-error">
        <div className="forge-card-header">
          <strong className="forge-card-title">{item.name}</strong>
        </div>
        <p className="forge-card-summary forge-error">
          Try again with a fixed script. {item.error}
        </p>
        {item.report && <pre className="forge-report">{item.report}</pre>}
      </div>
    );
  }

  const totalFaces = item.parts.reduce((sum, part) => sum + part.faces, 0);
  const solid = isForgeSolid(item.parts);
  const summary = `${item.parts.length} part${item.parts.length === 1 ? "" : "s"} · ${totalFaces} faces · ${solid ? "solid" : "needs work"}`;

  return (
    <div className="forge-card">
      {item.pngUrl && (
        <ForgeImage src={item.pngUrl} alt={item.name} className="forge-card-image" />
      )}
      <div className="forge-card-header">
        <strong className="forge-card-title">{item.name}</strong>
      </div>
      <p className="forge-card-summary" data-stat="summary">
        {summary}
      </p>
      {item.warnings.length > 0 && (
        <ul className="forge-card-warnings">
          {item.warnings.map((warning) => (
            <li key={warning} className="forge-warning">
              {warning}
            </li>
          ))}
        </ul>
      )}
      {item.glbUrl && (
        <button type="button" className="forge-card-open" onClick={controls.open}>
          Inspect in 3D
        </button>
      )}
    </div>
  );
}

function PartCell({ value }: { value: string | number | undefined }): ReactNode {
  return <td>{value === undefined ? "—" : value}</td>;
}

function ForgePanel(props: ForgeResult): ReactNode {
  const totalFaces = props.parts.reduce((sum, part) => sum + part.faces, 0);
  const solid = isForgeSolid(props.parts);

  return (
    <div className="forge-panel">
      {props.glbUrl ? (
        <ForgeViewer url={props.glbUrl} fallbackUrl={props.pngUrl ?? ""} name={props.name} />
      ) : (
        props.pngUrl && (
          <ForgeImage src={props.pngUrl} alt={props.name} className="forge-card-image" />
        )
      )}
      <div className="forge-panel-header">
        <strong className="forge-card-title">{props.name}</strong>
        <span className="forge-card-summary" data-stat="summary">
          {`${props.parts.length} part${props.parts.length === 1 ? "" : "s"} · ${totalFaces} faces · ${solid ? "solid" : "needs work"}`}
        </span>
      </div>
      {props.warnings.length > 0 && (
        <ul className="forge-card-warnings">
          {props.warnings.map((warning) => (
            <li key={warning} className="forge-warning">
              {warning}
            </li>
          ))}
        </ul>
      )}
      <table className="forge-parts">
        <thead>
          <tr>
            <th>Part</th>
            <th>Faces</th>
            <th>Watertight</th>
            <th>Pieces</th>
            <th>Genus</th>
            <th>Volume</th>
            <th>Bbox</th>
          </tr>
        </thead>
        <tbody>
          {props.parts.map((part, index) => (
            <tr key={`${part.name}-${index}`}>
              <td>{part.name}</td>
              <td>{part.faces}</td>
              <td>{part.watertight ? "ok" : "NO"}</td>
              <PartCell value={part.pieces} />
              <PartCell value={part.genus} />
              <PartCell value={part.volume} />
              <PartCell value={part.bbox} />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="forge-downloads">
        {props.glbUrl && (
          <a href={props.glbUrl} download>
            Download GLB
          </a>
        )}
        {props.stlUrl && (
          <a href={props.stlUrl} download>
            Download STL
          </a>
        )}
      </div>
    </div>
  );
}

export const forgeArtifactRenderer = defineArtifactRenderer<ForgeResult>({
  type: "forge_item",
  toolName: "forge_item",
  label: "Forged item",
  icon: <Box size={16} />,

  parser: ({ response }, { isStreaming }) => {
    if (isStreaming || !response) return null;
    let data: unknown;
    try {
      data = typeof response === "string" ? JSON.parse(response) : response;
    } catch {
      return null;
    }
    if (!isForgeResult(data)) return null;
    return {
      props: data,
      meta: data.pngUrl
        ? { id: `forge:${data.id}`, version: 1, heading: data.name }
        : null,
    };
  },

  preview: (props, controls) => <ForgeCard {...props} controls={controls} />,
  actual: (props) => <ForgePanel {...props} />,
});
