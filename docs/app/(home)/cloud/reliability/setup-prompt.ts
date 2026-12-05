/* The reliability page's prompt, shared by every setup button on it: the skill
   first, then the user's pick between the two ways onto reliability. Kept
   out of the client AgentPicker module so server pages get the string. */
export const RELIABILITY_SETUP_PROMPT = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`. Then set up OpenUI reliability for me. Ask me which setup I want: (A) move my app onto OpenUI Gateway, which runs Autofix in the stream, or (B) keep my existing inference and add Reliability Monitoring plus the Autofix API. Then use the skill to set up the option I pick.`;
