import { build } from "esbuild";

const entryPoints = {
  react: "react",
  "react-dom": "react-dom",
  "react-dom-client": "react-dom/client",
  "react-jsx-runtime": "react/jsx-runtime"
};

await build({
  entryPoints,
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  outdir: "public/vendor",
  entryNames: "[name]",
  chunkNames: "shared/[name]-[hash]",
  define: {
    "process.env.NODE_ENV": '"production"'
  },
  minify: true
});

console.log("Built React vendor bundles with shared chunks.");

