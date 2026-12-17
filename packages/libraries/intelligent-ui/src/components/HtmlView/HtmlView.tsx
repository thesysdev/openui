"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useThemeMode } from "../../shared/useThemeMode";
import { htmlViewStyles, names } from "./htmlView.styles";

export interface HtmlViewProps {
  /** A whole page: markup, inline styles and inline scripts. */
  html: string;
  /** In px; without one, the view fits its content. */
  height?: number;
  title?: string;
  /** Only these explicit numeric inputs are forwarded to the embedded page. */
  data?: Record<string, number>;
  /** Shows a placeholder instead, e.g. while the page is still streaming, so it does not reload on every chunk. */
  pending?: boolean;
}

// The page runs in a sandboxed iframe: scripts only, an opaque origin (no
// allow-same-origin, so no access to this app, its cookies or storage), no
// forms, popups or navigation of the app. Its CSP allows inline code and a few
// script CDNs, and no network otherwise.
const CDNS =
  "https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh";

const CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' ${CDNS}`,
  `style-src 'unsafe-inline' ${CDNS} https://fonts.googleapis.com`,
  "font-src https://fonts.gstatic.com data:",
  "img-src data: blob: https:",
  "media-src data: blob:",
  `connect-src ${CDNS}`,
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

// The view's own 1px border, top and bottom, around the page.
const BORDER = 2;

const MIN_HEIGHT = 80;

const MAX_HEIGHT = 2400;

const AUTO_START = 360;

// Reports the content height to the parent, so the view fits the page. The
// parent can ask again ("openui-intelligent-html-view-measure"): a server-rendered frame may
// report before the app is listening. A page sized from the viewport (100vh plus
// padding) grows with each frame resize, so then its html/body heights are released and a
// block inside that fills the viewport keeps its padding within it. Before the frame has a height,
// 100vh is 0, so measuring waits for one. After load the resize check moves behind the page's own
// resize script, so a canvas that script makes taller counts as growing with the frame.
const REPORTER = `<script>(function(){var last=0,vh=0,over=null,walked=false,grew=false,seen=innerHeight;function size(){return Math.ceil(document.documentElement.getBoundingClientRect().height)}function fit(){[document.documentElement,document.body].forEach(function(x){if(x){x.style.setProperty("min-height","0","important");x.style.setProperty("height","auto","important")}});if(walked)return;walked=true;var v=innerHeight;[].forEach.call(document.querySelectorAll("body *"),function(x){var c=getComputedStyle(x);if(Math.abs(parseFloat(c.minHeight)-v)<=1||Math.abs(parseFloat(c.height)-v)<=1)x.style.setProperty("box-sizing","border-box","important")})}function send(){if(!innerHeight)return addEventListener("resize",send,{once:true});var h=size(),v=innerHeight,o=h-v,tied=(grew||v!==seen)&&o>1&&over!==null&&v!==vh&&Math.abs(o-over)<=1;grew=false;seen=v;vh=v;over=o;if(tied){fit();h=size();if(h>=last)return}if(Math.abs(h-last)>1){last=h;parent.postMessage({type:"openui-intelligent-html-view-height",height:h},"*")}}addEventListener("message",function(e){if(e.source!==parent)return;if(e.data==="openui-intelligent-html-view-measure"){last=0;send()}else if(e.data&&e.data.type==="openui-intelligent-html-view-scheme")document.querySelector("style").sheet.cssRules[0].style.colorScheme=e.data.scheme});function mark(){grew=size()>last+1;seen=innerHeight}addEventListener("resize",mark);addEventListener("load",function(){send();setTimeout(function(){removeEventListener("resize",mark);addEventListener("resize",mark)})});new ResizeObserver(send).observe(document.documentElement);send()})()</script>`;

// Links and refresh tags would swap the page for another site, outside the CSP;
// in a srcdoc frame even a "#" link loads the app's own URL.
const STAY = `<script>addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href],area[href]"),h=a?a.getAttribute("href").trim():"";if(!a||/^javascript:/i.test(h))return;e.preventDefault();if(h[0]==="#"){var t=document.getElementById(h.slice(1));if(location.hash===h&&t)t.scrollIntoView();else location.hash=h.slice(1)}},true)</script>`;

const REFRESH = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh\b[^>]*>/gi;

function documentFor(html: string, scheme: "light" | "dark") {
  // The policy comes first, so it covers everything in the model's markup.
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:${scheme}}html,body{margin:0}body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}</style>${REPORTER}${STAY}${html.replace(REFRESH, "")}`;
}

/** A sandboxed HTML page with inline JS, for games and canvas. */
export function HtmlView({ html, height, title, pending, data }: HtmlViewProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const scheme = useThemeMode();
  const fixed =
    typeof height === "number" && height > 0
      ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height))
      : null;
  const [measured, setMeasured] = useState<number | null>(null);
  // A theme change is sent to the running page, so it keeps its state.
  const [page, setPage] = useState(() => ({ html, srcDoc: documentFor(html, scheme) }));
  if (page.html !== html) setPage({ html, srcDoc: documentFor(html, scheme) });
  const srcDoc = page.html === html ? page.srcDoc : documentFor(html, scheme);
  const sendScheme = useCallback(() => {
    frame.current?.contentWindow?.postMessage(
      { type: "openui-intelligent-html-view-scheme", scheme },
      "*",
    );
  }, [scheme]);
  useEffect(sendScheme, [sendScheme]);
  const sendData = useCallback(() => {
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const inputs = Object.entries(data).filter(([, value]) => Number.isFinite(value));
    // The scripts-only sandbox has an opaque origin. Send only explicit finite numbers.
    if (inputs.length) frame.current?.contentWindow?.postMessage(Object.fromEntries(inputs), "*");
  }, [data]);
  useEffect(sendData, [sendData]);

  useEffect(() => {
    if (fixed) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: unknown; height?: unknown };
      if (
        data?.type === "openui-intelligent-html-view-height" &&
        typeof data.height === "number" &&
        Number.isFinite(data.height)
      ) {
        setMeasured(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, data.height + BORDER)));
      }
    };
    window.addEventListener("message", onMessage);
    frame.current?.contentWindow?.postMessage("openui-intelligent-html-view-measure", "*");
    return () => window.removeEventListener("message", onMessage);
  }, [fixed]);

  // A page that is still streaming would reload on every chunk; it runs once complete.
  const boxHeight = fixed ?? measured ?? AUTO_START;
  return (
    <div className={clsx(htmlViewStyles.root, names.root)} style={{ height: boxHeight }}>
      {pending ? (
        <div className={clsx(htmlViewStyles.wait, names.wait)}>Preparing the interactive view…</div>
      ) : (
        <iframe
          // Chrome can keep the first page when srcdoc changes right after insertion.
          key={srcDoc}
          ref={frame}
          className={clsx(htmlViewStyles.frame, names.frame)}
          title={title || "Interactive view"}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          onLoad={() => {
            sendScheme();
            sendData();
          }}
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      )}
    </div>
  );
}
