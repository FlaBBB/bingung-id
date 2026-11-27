import "@fontsource-variable/geist";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@/styles.css";
import { render } from "solid-js/web";
import App from "@/App";

// Entry for the prototype at /app (see src/main.tsx).
document.title = "bingung.id — prototype";
render(() => <App />, document.getElementById("root")!);
