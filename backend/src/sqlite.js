// Thin wrapper over Node's built-in SQLite (node:sqlite, Node 22.5+) that exposes the small
// better-sqlite3-style API the app uses. No native module to compile, so it installs on any Node version.
import { DatabaseSync } from 'node:sqlite';

export default class Database {
  constructor(path) {
    this.db = new DatabaseSync(path);
  }

  pragma(statement) {
    this.db.exec(`PRAGMA ${statement}`);
  }

  exec(sql) {
    this.db.exec(sql);
  }

  prepare(sql) {
    const st = this.db.prepare(sql);
    return {
      run: (...args) => {
        const r = st.run(...args);
        return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
      },
      get: (...args) => st.get(...args),
      all: (...args) => st.all(...args)
    };
  }

  transaction(fn) {
    return (...args) => {
      this.db.exec('BEGIN');
      try {
        const result = fn(...args);
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    };
  }
}
