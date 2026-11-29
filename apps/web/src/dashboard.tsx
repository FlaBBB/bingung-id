import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/bricolage-grotesque";
import "./styles.css";
import { render } from "solid-js/web";
import App from "./routes/App";

// Entry for the account pages: /masuk, /daftar, /dashboard (see src/main.tsx).
render(() => <App />, document.getElementById("root")!);
