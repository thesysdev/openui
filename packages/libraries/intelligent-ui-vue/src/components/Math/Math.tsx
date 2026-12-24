import { clsx } from "clsx";
import { defineComponent, onBeforeUnmount, onMounted, shallowRef } from "vue";
import { mathStyles, names } from "../../common/components/Math/math.styles";
import { loadedKatex, loadKatex, texToHtml } from "../../common/components/Math/tex";
import { isHydrating } from "../../vue/id";
import { optionalBoolean } from "../../vue/props";

/** A LaTeX formula, rendered with KaTeX. */
export const MathBlock = defineComponent({
  name: "MathBlock",
  props: {
    /** A LaTeX formula, e.g. "E = mc^2". */
    tex: { type: String, required: true },
    /** Sits in a line of text rather than on its own line. */
    inline: optionalBoolean,
    /** While true, a formula that does not parse yet keeps showing the last one that did. */
    streaming: optionalBoolean,
  },
  setup(props) {
    // The server sent the source, so while its HTML is taken over the formula is still that.
    const katex = shallowRef(isHydrating() ? undefined : loadedKatex());
    let mounted = true;
    onBeforeUnmount(() => (mounted = false));
    onMounted(() => {
      if (katex.value) return;
      loadKatex().then(
        (loaded) => {
          if (mounted) katex.value = loaded;
        },
        () => {
          // The formula stays its source. The next one tries again.
        },
      );
    });
    let lastGood = "";
    const html = () => {
      const { tex, inline, streaming } = props;
      try {
        return (lastGood = texToHtml(katex.value!, tex, !!inline, true));
      } catch {
        return streaming ? lastGood : texToHtml(katex.value!, tex, !!inline, false);
      }
    };
    return () => {
      const { tex, inline } = props;
      // Until KaTeX loads (and in static HTML, or if it fails) the formula reads as its source.
      if (!katex.value) {
        const source = <code>{tex}</code>;
        return inline ? source : <div>{source}</div>;
      }
      return inline ? (
        <span class={clsx(mathStyles.root, names.root)} innerHTML={html()} />
      ) : (
        <div
          class={clsx(mathStyles.root, names.root, mathStyles.block, names.block)}
          innerHTML={html()}
        />
      );
    };
  },
});
