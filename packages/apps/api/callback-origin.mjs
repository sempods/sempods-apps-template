// @sempods/apps/callback-origin: moves a page to the origin of its sign-in
// callback. Browser code without imports: it adds nothing of the tooling to
// an app's bundle.

/**
 * A published build signs in only on the origin of its identity's
 * `redirectUri`. Opened on another origin that serves the same files, such as
 * a host's default or per-deploy address, the page continues there with the
 * same path, query and fragment, and the function returns `true`: start
 * nothing else then. Without an identity, or on the callback's origin, as in
 * local development and on the fixed preview address, it returns `false`.
 */
export function moveToCallbackOrigin(options) {
  const redirectUri = options?.identity?.redirectUri;
  if (!redirectUri) return false;
  const { origin } = new URL(redirectUri);
  if (origin === location.origin) return false;
  location.replace(
    origin + location.pathname + location.search + location.hash,
  );
  return true;
}
