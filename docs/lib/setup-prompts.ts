/* What each "Setup for agents" button puts on the clipboard: a prompt to
   paste into a coding agent, copied verbatim with nothing appended. Every
   one starts by installing the OpenUI skill. Kept in one plain module, out
   of the client AgentPicker, so server pages get the strings and the
   prompts can be read and edited side by side. */

const INSTALL_SKILL = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`.`;

/* The homepage: open-ended, a new app or OpenUI in an existing one. */
export const AGENT_SETUP_PROMPT = `${INSTALL_SKILL} Ask me what I want to build and whether to start a new app or integrate OpenUI into my existing one, then use the skill to complete it. When it's built, run the app, send one message, and check that the reply renders before telling me it works.`;

/* The Gateway page: the same skill, pointed at Gateway. */
export const GATEWAY_SETUP_PROMPT = `${INSTALL_SKILL} Ask me whether to build a new app on OpenUI Gateway or move my existing app onto it, then use the skill to complete it. When it's done, run the app, send one message through Gateway, and check that the server log shows it succeeded before telling me it works.`;

/* The Dashboards page: the same skill, pointed at live dashboards. */
export const DASHBOARDS_SETUP_PROMPT = `${INSTALL_SKILL} Ask me whether to build a new app with live dashboards (scaffold it with \`npx @openuidev/cli@latest create --example assistant-ui-dashboards\`) or add them to my existing one, then follow the skill's dashboards guide to complete it. When it's done, run the app, ask for one dashboard, and check that it renders with data before telling me it works.`;

/* The Reliability page, shared by every setup button on it. It assumes an
   existing OpenUI app, then lets the user pick between the two ways onto
   reliability. */
export const RELIABILITY_SETUP_PROMPT = `${INSTALL_SKILL} Then set up OpenUI reliability for me. Ask me which setup I want: (A) move my app onto OpenUI Gateway, which runs Autofix in the stream, or (B) keep my existing inference and add Reliability Monitoring plus the Autofix API. Then use the skill to set up the option I pick. When it's done, run the app, send one message, and check that the server log shows it succeeded and the request shows up in the Reliability dashboard at https://console.thesys.dev/reliability before telling me it works.`;

/* The Observability SDK docs page: no choice of path, just the SDK in the
   app that renders OpenUI, for Reliability to track every request. */
export const OBSERVABILITY_SDK_SETUP_PROMPT = `${INSTALL_SKILL} Then add the OpenUI Observability SDK to my app so OpenUI Reliability tracks every request. Install \`@openuidev/observability-cloud\` in the app that renders OpenUI, ask me for a client key from https://console.thesys.dev/keys, and call \`Observability.init\` once in the app's entry file. When it's done, run the app, send one message, and check that the request shows up in the Reliability dashboard at https://console.thesys.dev/reliability before telling me it works.`;

/* The Review page and docs, shared by every setup button: Gateway, then
   OpenUI Sessions turned on. */
export const REVIEW_SETUP_PROMPT = `${INSTALL_SKILL} Then set up OpenUI Review for me by integrating OpenUI Gateway. Plan the integration and confirm it with me before making any changes. Then use the skill to move my app onto Gateway. Sessions only show what users asked and what they got back once OpenUI Sessions is turned on in the OpenUI Console at https://console.thesys.dev/org, so remind me to turn it on there, then run a conversation and check that it shows up at https://console.thesys.dev/sessions before telling me it works.`;

