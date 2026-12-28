/**
 * OpenUI's Intelligent UI library for Vue: components a model arranges itself into an answer, and
 * generic @functions the answer computes with.
 */
import "./common/styles";

export type { IntelligentTheme, Theme } from "./common/components/ThemeProvider/defaultThemes";
export { additionalRules, examples, promptOptions } from "./common/lib/prompt-options";
export { ThemeProvider, type ThemeProviderProps } from "./components/ThemeProvider/ThemeProvider";
export { componentGroups, intelligentComponents, library } from "./lib/library";
