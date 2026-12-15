import clsx from "clsx";
import { names, youTubeStyles } from "./youTube.styles";

const YT =
  /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/|\/v\/)([\w-]{11})|^([\w-]{11})(?:[?&#]|$)/;
// t=90, t=90s, t=1m30s, t=1h2m3s or start=90
const START = /[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?(?:[&#]|$)/;

function startOf(video: string) {
  const m = START.exec(video);
  const seconds = m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  return seconds > 0 ? `?start=${seconds}` : "";
}

export interface YouTubeProps {
  /** A video id or a YouTube URL. */
  video: string;
  title?: string;
}

/** An embedded YouTube video, played from youtube-nocookie.com. */
export function YouTube({ video, title }: YouTubeProps) {
  const m = YT.exec(video.trim());
  const id = m?.[1] ?? m?.[2];
  if (!id) return null;
  return (
    <div className={clsx(youTubeStyles.root, names.root)}>
      <iframe
        className={clsx(youTubeStyles.frame, names.frame)}
        src={`https://www.youtube-nocookie.com/embed/${id}${startOf(video.trim())}`}
        title={title || "YouTube video"}
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
      />
    </div>
  );
}
