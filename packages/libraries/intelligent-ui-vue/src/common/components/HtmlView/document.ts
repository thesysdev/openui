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

// Reports the content height to the parent, again when asked, so the view fits the page.
const REPORTER = `<script>(function(){var last=0,vh=0,over=null,walked=false,grew=false,seen=innerHeight;function size(){return Math.ceil(document.documentElement.getBoundingClientRect().height)}function fit(){[document.documentElement,document.body].forEach(function(x){if(x){x.style.setProperty("min-height","0","important");x.style.setProperty("height","auto","important")}});if(walked)return;walked=true;var v=innerHeight;[].forEach.call(document.querySelectorAll("body *"),function(x){var c=getComputedStyle(x);if(Math.abs(parseFloat(c.minHeight)-v)<=1||Math.abs(parseFloat(c.height)-v)<=1)x.style.setProperty("box-sizing","border-box","important")})}function send(){if(!innerHeight)return addEventListener("resize",send,{once:true});var h=size(),v=innerHeight,o=h-v,tied=(grew||v!==seen)&&o>1&&over!==null&&v!==vh&&Math.abs(o-over)<=1;grew=false;seen=v;vh=v;over=o;if(tied){fit();h=size();if(h>=last)return}if(Math.abs(h-last)>1){last=h;parent.postMessage({type:"openui-intelligent-html-view-height",height:h},"*")}}addEventListener("message",function(e){if(e.source!==parent)return;if(e.data==="openui-intelligent-html-view-measure"){last=0;send()}else if(e.data&&e.data.type==="openui-intelligent-html-view-scheme")document.querySelector("style").sheet.cssRules[0].style.colorScheme=e.data.scheme});function mark(){grew=size()>last+1;seen=innerHeight}addEventListener("resize",mark);addEventListener("load",function(){send();setTimeout(function(){removeEventListener("resize",mark);addEventListener("resize",mark)})});new ResizeObserver(send).observe(document.documentElement);send()})()</script>`;

// Links and refresh tags would swap the page; in a srcdoc frame even "#" loads the app's URL.
const STAY = `<script>addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href],area[href]"),h=a?a.getAttribute("href").trim():"";if(!a||/^javascript:/i.test(h))return;e.preventDefault();if(h[0]==="#"){var t=document.getElementById(h.slice(1));if(location.hash===h&&t)t.scrollIntoView();else location.hash=h.slice(1)}},true)</script>`;

const REFRESH = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh\b[^>]*>/gi;

/** The whole page an iframe gets: the policy, the kit's own scripts, then the html. */
export function documentFor(html: string, scheme: "light" | "dark") {
  // The policy comes first, so it covers everything in the model's markup.
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:${scheme}}html,body{margin:0}body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}</style>${REPORTER}${STAY}${html.replace(REFRESH, "")}`;
}
