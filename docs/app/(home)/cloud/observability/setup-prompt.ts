/* The observability page's prompt, shared by every setup button on it: the
   skill first, then the two steps the SDK needs. Kept out of the client
   AgentPicker module so server pages get the string. */
export const OBSERVABILITY_SETUP_PROMPT = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`. Then set up OpenUI Observability for me: create a frontend API key in the OpenUI Console at console.thesys.dev/client-api-keys, install @openuidev/observability-cloud, and call Observability.init with that key once at my app's entry point. Then use the skill to check that sessions show up in the console.`;
