import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/bricolage-grotesque";
import "./styles.css";
import type { Component } from "solid-js";
import { render } from "solid-js/web";

// Dev-only section preview (preview.html is not a build entry): `/preview.html?only=Demo`
// renders components/landing/Demo.tsx alone, so a broken section elsewhere can't block it.
// The module is chosen from the URL at runtime, hence the glob instead of static imports.
const sections = import.meta.glob<{ default: Component }>("./components/landing/*.tsx");
const name = new URLSearchParams(location.search).get("only") ?? "";
const load = sections[`./components/landing/${name}.tsx`];
const root = document.getElementById("root")!;

if (load) {
  const { default: Section } = await load();
  render(() => <main class="flex-1"><Section /></main>, root);
} else {
  root.textContent = `Unknown section "${name}". Try one of: ${Object.keys(sections).join(", ")}`;
}
