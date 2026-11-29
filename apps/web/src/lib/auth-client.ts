import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/solid";

/**
 * Same-origin auth client: the Bun process serves `/api/auth` next to the SPA, and Vite
 * proxies `/api` in development, so no absolute URL is needed. Only the dashboard bundle
 * imports this file — the landing page and the prototype never load it.
 *
 * `inferAdditionalFields` gives `signUp.email({ role })` and `useSession().data.user.role`
 * their types without importing the server's `auth` object into the browser bundle.
 */
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    inferAdditionalFields({
      user: {
        role: { type: ["student", "lecturer"], required: true, defaultValue: "student" },
      },
    }),
  ],
});

export type Session = typeof authClient.$Infer.Session;
export type User = Session["user"];
export type Role = User["role"];
