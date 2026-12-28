import { clsx } from "clsx";
import { playerUrl } from "../../common/components/YouTube/video";
import { names, youTubeStyles } from "../../common/components/YouTube/youTube.styles";

export interface YouTubeProps {
  /** A video id or a YouTube URL. */
  video: string;
  title?: string;
}

/** An embedded YouTube video, played from youtube-nocookie.com. */
export function youTube({ video, title }: YouTubeProps) {
  const src = playerUrl(video);
  if (!src) return null;
  return (
    <div class={clsx(youTubeStyles.root, names.root)}>
      {/* The address comes last, so it never loads without the limits before it. */}
      <iframe
        class={clsx(youTubeStyles.frame, names.frame)}
        title={title || "YouTube video"}
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerpolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups"
        src={src}
      />
    </div>
  );
}
