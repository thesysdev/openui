import clsx from "clsx";
import { names, youTubeStyles } from "./youTube.styles";

const HOST =
  /^(?:https?:)?(?:\/\/)?(?:[\w-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?=[/?#]|$)/i;
const PATH = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/|\/v\/)([\w-]{11})(?![\w-])/;
const BARE = /^([\w-]{11})(?:[?&#]|$)/;

/** The 11-character id of a bare id or a YouTube address; nothing for another site. */
const idOf = (video: string) =>
  BARE.exec(video)?.[1] ?? (HOST.test(video) ? PATH.exec(video)?.[1] : undefined);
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
  const id = idOf(video.trim());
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
        sandbox="allow-scripts allow-same-origin allow-popups"
      />
    </div>
  );
}
