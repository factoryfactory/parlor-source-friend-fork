import { DatabaseSync } from "node:sqlite";
// Small compatibility layer for the same prepared statements used by the hosted D1 Worker.
export function localDatabase(schema) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(schema);
  return {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => statement.get(...args),
            run: () => ({
              meta: { changes: Number(statement.run(...args).changes) },
            }),
            all: () => ({ results: statement.all(...args) }),
          };
        },
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const entries = statements.map((s) => s.all());
        sqlite.exec("COMMIT");
        return entries;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    prune(now) {
      sqlite.prepare("DELETE FROM seats WHERE seen < ?").run(now - 120000);
      sqlite.prepare("DELETE FROM signals WHERE sent < ?").run(now - 150000);
    },
    close() {
      sqlite.close();
    },
  };
}
