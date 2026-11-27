import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/bricolage-grotesque";
import "./styles.css";
import { render } from "solid-js/web";
import App from "./App";

// Entry for the landing page at / (see src/main.tsx).
render(() => <App />, document.getElementById("root")!);
