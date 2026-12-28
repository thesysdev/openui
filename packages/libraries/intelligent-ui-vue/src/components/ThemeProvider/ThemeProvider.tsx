import {
  computed,
  defineComponent,
  inject,
  onBeforeMount,
  onBeforeUnmount,
  provide,
  watch,
  type ComputedRef,
  type InjectionKey,
  type PropType,
} from "vue";
import {
  defaultDarkTheme,
  defaultLightTheme,
  type IntelligentTheme,
  type Theme,
} from "../../common/components/ThemeProvider/defaultThemes";
import { cssVars, splitTheme } from "../../common/components/ThemeProvider/variables";
import {
  defaultDarkTheme as baseDarkTheme,
  defaultLightTheme as baseLightTheme,
  createTheme,
  themeToCssVars,
  type Theme as BaseTheme,
  type ThemeMode,
} from "../../common/react-components";
import { createStyleTag } from "../../common/react-components/styles/styleTag";
import { tokens } from "../../common/shared/tokens";
import { useUniqueId } from "../../vue/id";
import { text } from "../../vue/props";

/** Props for the library's {@link ThemeProvider}. */
export interface ThemeProviderProps {
  /** Active colour scheme. Defaults to the nearest ThemeProvider's mode, otherwise `"light"`. */
  mode?: ThemeMode;
  /** Partial overrides for light mode: OpenUI's keys and the library's `intelligent*` keys. */
  lightTheme?: Theme;
  /**
   * Partial overrides for dark mode. When omitted, `lightTheme` applies to both modes. A nested
   * provider's overrides apply on top of its parent's.
   */
  darkTheme?: Theme;
}

interface ThemeContext {
  mode: ComputedRef<ThemeMode>;
  /** The library's resolved `intelligent*` keys for the active mode. */
  theme: ComputedRef<IntelligentTheme>;
  /** This provider's overrides for each mode, its parent's included, for a nested provider to build on. */
  overrides: ComputedRef<{ light: Theme; dark: Theme }>;
  /** A class that carries the theme to what is drawn elsewhere on the page. */
  portalClass: string;
}

const THEME: InjectionKey<ThemeContext> = Symbol("intelligent-ui-theme");

/** The nearest ThemeProvider, or `null` outside one. */
export const useIntelligentTheme = () => inject(THEME, null);

/** Light or dark, from the nearest ThemeProvider; light outside one. */
export function useThemeMode() {
  const theme = useIntelligentTheme();
  return () => theme?.mode.value ?? "light";
}

/** Keeps a style tag in the page's head while the component is on it, and up to date. */
function useStyleTag(attribute: string, id: string, rules: () => string) {
  let tag: HTMLStyleElement | undefined;
  // Before the content is drawn, so it never shows without its theme. Neither hook runs on a server.
  onBeforeMount(() => {
    tag = createStyleTag();
    tag.setAttribute(attribute, id);
    tag.textContent = rules();
    document.head.appendChild(tag);
  });
  watch(rules, (text) => {
    if (tag) tag.textContent = text;
  });
  onBeforeUnmount(() => tag?.remove());
}

/**
 * Themes the Intelligent UI library: light or dark, with overrides for OpenUI's keys and the
 * library's own `intelligent*` keys. It is scoped to its own children: it never writes to `body`.
 *
 * - A nested provider takes its parent's mode unless it sets one, and builds on its parent's
 *   overrides.
 * - Without one, a response's root `Col` wraps itself in a default provider.
 */
export const ThemeProvider = defineComponent({
  name: "ThemeProvider",
  props: {
    mode: text<ThemeMode>(),
    lightTheme: Object as PropType<Theme>,
    darkTheme: Object as PropType<Theme>,
  },
  setup(props, { slots }) {
    const id = useUniqueId();
    const parent = useIntelligentTheme();
    const mode = computed<ThemeMode>(() => props.mode ?? parent?.mode.value ?? "light");
    const scope = `openui-intelligent-theme-${id}`;
    const portalClass = `openui-theme-portal-${id}`;

    // A nested provider builds on its parent's overrides, so it changes only what it sets itself.
    const overrides = computed(() => ({
      light: { ...parent?.overrides.value.light, ...props.lightTheme },
      dark: { ...parent?.overrides.value.dark, ...(props.darkTheme ?? props.lightTheme) },
    }));
    const own = computed(() =>
      splitTheme(mode.value === "light" ? overrides.value.light : overrides.value.dark),
    );
    const theme = computed<IntelligentTheme>(() => ({
      ...(mode.value === "light" ? defaultLightTheme : defaultDarkTheme),
      ...own.value.intelligent,
    }));
    const baseTheme = computed<BaseTheme>(() => ({
      ...(mode.value === "light" ? baseLightTheme : baseDarkTheme),
      // Warns about a mistyped key while developing.
      ...createTheme(own.value.components),
    }));
    provide(THEME, { mode, theme, overrides, portalClass });

    // The library's variables, then OpenUI's, on this provider's scope and on what it draws elsewhere.
    const selector = `.${scope}, .${portalClass}`;
    // The text colour and font too: the library's Text sets neither and inherits them, so without
    // this a light library on a dark page would show the page's light text on its light cards, in
    // the page's font.
    useStyleTag(
      "data-openui-intelligent-theme",
      id,
      () =>
        `${selector} { color-scheme: ${mode.value}; color: var(--openui-text-neutral-primary); font-family: ${tokens.font}; ${cssVars(theme.value)} }`,
    );
    useStyleTag(
      "data-openui-theme",
      id,
      () => `${selector} { ${themeToCssVars({ ...baseTheme.value })} }`,
    );

    return () => (
      <div class={scope} data-openui-intelligent-mode={mode.value} style={{ display: "contents" }}>
        {slots.default?.()}
      </div>
    );
  },
});

/** Draws its slot in a default ThemeProvider, unless a ThemeProvider is already above. */
export const RootTheme = defineComponent({
  name: "RootTheme",
  setup(_, { slots }) {
    const themed = !!useIntelligentTheme();
    return () =>
      themed ? slots.default?.() : <ThemeProvider>{() => slots.default?.()}</ThemeProvider>;
  },
});
