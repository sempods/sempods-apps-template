// Types of @sempods/apps/data-contract. A definition is what fields() of
// @sempods/client-sdk/edit returns; only the parts compared are named here.

/** One field of a fields() definition, as the comparison reads it. */
export interface ComparedField {
  readonly kind: string;
  readonly predicate: string;
  readonly language?: string | null;
  readonly optional?: boolean;
  readonly empty?: 'reject' | 'allow';
  readonly absent?: boolean;
  readonly on?: string;
  readonly off?: string;
  readonly orDateTime?: true;
}

/** A fields() definition, as the comparison reads it. */
export interface ComparedDefinition {
  readonly fields: { readonly [name: string]: ComparedField };
  readonly type?: string;
  readonly timestamps?: {
    readonly created: readonly string[];
    readonly modified: readonly string[];
  };
}

/** The modules below `src` that call fields(). */
export interface FieldModules {
  /** Absolute paths of the .ts modules, for the test to import. */
  readonly modules: readonly string[];
  /** Paths below `src` of components (.tsx) that define fields themselves. */
  readonly components: readonly string[];
}

/**
 * The modules below `src` that define fields(), leaving out tests,
 * generated files and src/examples/.
 */
export function fieldModules(src: string): FieldModules;

export interface FieldComparison {
  /** Where a definition and the shapes disagree. */
  readonly problems: readonly string[];
  /** Predicates of the shapes no definition covers; not checked. */
  readonly notCovered: readonly string[];
}

/**
 * Compares fields() definitions, by a name for messages, with the active
 * shapes in `shapesFile` for the same rdf:type, by validating sample records
 * as fields() writes them with a SHACL engine.
 */
export function compareFields(
  definitions: { readonly [name: string]: unknown },
  shapesFile: string,
): Promise<FieldComparison>;
