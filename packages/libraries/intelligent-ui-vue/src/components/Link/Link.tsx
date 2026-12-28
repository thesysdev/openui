import { clsx } from "clsx";
import { ArrowUpRight } from "lucide";
import { defineComponent } from "vue";
import { linkStyles, names } from "../../common/components/Link/link.styles";
import { autoDir } from "../../common/shared/dir";
import { webUrl } from "../../common/shared/url";
import { drawIcon, icon } from "../Icon/LucideIcon";

const arrow = icon("arrow-up-right", ArrowUpRight);

/** Opens an http(s) URL in a new tab. */
export const Link = defineComponent({
  name: "Link",
  props: {
    /** An absolute http(s) URL; anything else renders the text without a link. */
    url: { type: String, required: true },
    /** The link text; without any, the URL's host name. */
    text: String,
  },
  setup(props) {
    return () => {
      const { text } = props;
      const href = webUrl(props.url);
      if (!href) return <span>{text}</span>;
      return (
        <a
          dir={text ? autoDir(text) : "auto"}
          class={clsx(linkStyles.root, names.root)}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {text || new URL(href).hostname}
          {drawIcon(arrow, 24, clsx(linkStyles.arrow, names.arrow))}
        </a>
      );
    };
  },
});
