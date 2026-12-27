// The types of ./database.mjs, which says why it isn't TypeScript.

/** Runs one statement, its values sent as parameters. Answers how many rows it touched. */
export type Sql = (
	statement: TemplateStringsArray,
	...values: readonly (string | number)[]
) => Promise<{ readonly count: number }>;

/**
 * Runs `work` on a connection to the database at `url`, then closes it. Throws for a host that isn't
 * this machine. No message holds the URL, which carries a password.
 */
export function withDatabase<T>(url: string, work: (sql: Sql) => Promise<T>): Promise<T>;
