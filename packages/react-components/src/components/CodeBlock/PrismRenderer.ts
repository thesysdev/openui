// Keep the asynchronous chunk limited to Prism. Importing the entire namespace
// also pulls in the unrelated highlight.js language catalog in some bundlers.
export { Prism as default } from "react-syntax-highlighter";
