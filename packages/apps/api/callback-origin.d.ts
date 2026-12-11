// Types of @sempods/apps/callback-origin.

/**
 * Moves the page to the origin of `options.identity.redirectUri`, keeping
 * path, query and fragment, when it is opened on another origin. Returns
 * `true` when it did: start nothing else then. Pass the app's
 * `runtimeOptions`.
 */
export function moveToCallbackOrigin(options: {
  readonly identity?: { readonly redirectUri: string };
}): boolean;
