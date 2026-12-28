import { definitions } from "../../common/lib/definitions";
import { Photo } from "../../components/Photo/Photo";
import { bind } from "../bind";

export const Image = bind(definitions.Image, (p) => () => {
  const { alt, src, aspectRatio, radius, fit } = p.props;
  return <Photo alt={alt} src={src} aspectRatio={aspectRatio} radius={radius} fit={fit} />;
});
