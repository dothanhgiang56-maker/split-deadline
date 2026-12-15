// Preserve quoted text and comments while converting positional SQLite binds.
export function toPostgresSQL(sql: string): string {
  let index = 0;
  return sql
    .replace(/^\s*PRAGMA[^;]+;/gmi, "")
    .replace(/\bBLOB\b/g, "BYTEA")
    .replace(/datetime\('now'\)/g, "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')")
    .replace(/('(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/)|\?/g,
      (match, quoted: string | undefined) => quoted ? match : `$${++index}`);
}
