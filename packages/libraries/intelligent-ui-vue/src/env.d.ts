// KaTeX's stylesheet, loaded with import() on first use.
declare module "*.css";
// One icon's drawing. lucide only publishes types for the whole set.
declare module "lucide/dist/esm/icons/*.js" {
  const drawing: [tag: string, attributes: Record<string, string | number>][];
  export default drawing;
}
