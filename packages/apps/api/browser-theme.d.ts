// Types of @sempods/apps/browser-theme.

/**
 * Gives every `<meta name="theme-color" data-sempods-theme>` the page's
 * resolved `--background`. Call it after applying an explicit appearance.
 */
export function syncBrowserTheme(): void;

/**
 * Synchronizes now, after pending stylesheets load and whenever the system's
 * appearance changes. The returned function stops following.
 */
export function followBrowserTheme(): () => void;
