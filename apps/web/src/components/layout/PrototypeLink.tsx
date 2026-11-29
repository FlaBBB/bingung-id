import type { JSX } from "solid-js";

/**
 * A link into the prototype at `/app`.
 *
 * It must be a plain `<a>`, not the router's `<A>`: `/app` is a separate document with its
 * own bundle, so the dashboard router has no route for it and would answer with its 404.
 */
export default function PrototypeLink(props: {
	class?: string;
	onClick?: (event: MouseEvent) => void;
	children: JSX.Element;
}) {
	return (
		<a href="/app" class={props.class} onClick={(event) => props.onClick?.(event)}>
			{props.children}
		</a>
	);
}
