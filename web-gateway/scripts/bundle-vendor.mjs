import { build } from "esbuild";

const targets = [
  { entry: "react", outfile: "public/vendor/react.js" },
  { entry: "react-dom", outfile: "public/vendor/react-dom.js" },
  { entry: "react-dom/client", outfile: "public/vendor/react-dom-client.js" },
  { entry: "react/jsx-runtime", outfile: "public/vendor/react-jsx-runtime.js" }
];

for (const { entry, outfile } of targets) {
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "browser",
    define: {
      "process.env.NODE_ENV": '"production"'
    },
    minify: true,
    outfile
  });
  console.log(`Built ${outfile}`);
}

