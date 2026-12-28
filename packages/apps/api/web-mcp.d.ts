// Structural types keep the optional reader out of the tooling's dependencies.
type Labels = Readonly<Record<string, string>>;
type Described = { name: Labels; description: Labels };
interface Profile {
  url: string;
  version: string;
  shapes: readonly (Described & {
    iri: string;
    types: readonly string[];
    fields: readonly (Described & { path: string; node?: string })[];
  })[];
}

export type PublicSource = { pod: string } | { pod: string; context: string; profile: 'self' };

/** Called by sempods.generated.ts with the app's validated public sources. */
export function publicReading(
  basePath: string,
  sources: readonly PublicSource[],
  version?: string,
): {
  shapesUrl: string;
  publicPods: {
    pod: string;
    app?: string;
    guidance?: string;
    profiles?: { context: string; profile: string; loadProfile(signal: AbortSignal): Promise<Profile> }[];
  }[];
};
