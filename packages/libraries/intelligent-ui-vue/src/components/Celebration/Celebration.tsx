import { clsx } from "clsx";
import {
  defineComponent,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  shallowRef,
  Teleport,
} from "vue";
import {
  celebrationStyles,
  DRIFT,
  names,
  SPIN,
} from "../../common/components/Celebration/celebration.styles";
import { tokens } from "../../common/shared/tokens";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";

const CONFETTI = [
  tokens.chart1,
  tokens.chart2,
  tokens.chart3,
  tokens.chart4,
  tokens.chart5,
  tokens.chart6,
];
const PIECES = Array.from({ length: 70 }, (_, i) =>
  style({
    left: `${(i * 37) % 100}%`,
    background: CONFETTI[i % CONFETTI.length],
    animationDelay: `${(i % 10) * 40}ms`,
    animationDuration: `${1200 + ((i * 53) % 900)}ms`,
    [DRIFT as string]: `${((i * 71) % 200) - 100}px`,
    [SPIN as string]: `${(i * 97) % 720}deg`,
  }),
);

/** Bursts confetti over the page when its condition turns true. */
export const Celebration = defineComponent({
  name: "Celebration",
  props: {
    /** Confetti bursts when this turns true. */
    when: { type: Boolean, required: true },
    /** While paused (e.g. the answer is still streaming), changes to `when` are ignored. */
    paused: { type: Boolean, required: true },
  },
  setup(props) {
    // The confetti is drawn at the end of the page, outside the ThemeProvider's scope, so it
    // carries the provider's class to keep the theme's chart colors.
    const theme = useIntelligentTheme();
    const burst = shallowRef(0);
    // Celebrate what the user just did: only after a click or key press since this mounted. When a
    // finished chat is opened again, its condition is false until the saved state is restored; that
    // is no reason for confetti. The click that opened the chat came before this mounted.
    let acted = false;
    const act = () => {
      acted = true;
    };
    onMounted(() => {
      document.addEventListener("pointerdown", act, true);
      document.addEventListener("keydown", act, true);
    });
    onBeforeUnmount(() => {
      document.removeEventListener("pointerdown", act, true);
      document.removeEventListener("keydown", act, true);
    });
    let was: boolean | undefined;
    usePageEffect(
      () => [props.when, props.paused] as const,
      ([when, paused]) => {
        if (paused) return;
        if (was === false && when && acted) burst.value++;
        was = when;
      },
    );
    usePageEffect(
      () => [burst.value] as const,
      ([shown]) => {
        if (!shown) return;
        const timer = setTimeout(() => (burst.value = 0), 2200);
        return () => clearTimeout(timer);
      },
    );
    // A page that <KeepAlive> puts away stays mounted, and the confetti is not inside it.
    onDeactivated(() => {
      burst.value = 0;
    });
    return () =>
      burst.value ? (
        <Teleport to="body">
          <div
            key={burst.value}
            class={clsx(celebrationStyles.root, names.root, theme?.portalClass)}
            aria-hidden="true"
          >
            {PIECES.map((look, i) => (
              <i key={i} class={clsx(celebrationStyles.piece, names.piece)} style={look} />
            ))}
          </div>
        </Teleport>
      ) : null;
  },
});
