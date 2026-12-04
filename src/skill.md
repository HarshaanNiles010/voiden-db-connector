# Database Connector

Adds two blocks for querying databases from a .void file. A section with these blocks is a request like any other: Run or Cmd/Ctrl+Enter sends it, and the result opens in the response panel. The Runner CLI does not run them yet.

- `db-connection` (inserted with `/database`, together with an empty `db-query` block): one attribute, `connection`, a connection string:
  - `postgres://user:pass@host:5432/db` (also `postgresql://`; `?sslmode=require` works)
  - `mysql://user:pass@host:3306/db` or `mariadb://…`
  - `sqlite:./relative/to/project.db`, `sqlite:/absolute/path.db` or `:memory:`
- `db-query` (inserted with `/sql`): attributes `sql` and an optional `name` (a label the user edits in the block header; shown in the response and used to pick queries in Compare). It runs against the `db-connection` in the same request; a request without one fails and asks for a database block (link one to reuse a connection). One `db-connection` and one `db-query` per request. Several statements separated by `;` run in order on one connection; the result of the last one is shown.

In the file they are saved as YAML blocks:

```void
---
type: db-connection
attrs:
  connection: postgres://app:{{DB_PASSWORD}}@localhost:5432/app
---
```

```void
---
type: db-query
attrs:
  sql: |-
    SELECT id, email
    FROM users
    LIMIT 100;
---
```

Never put a database password in a .void file. Use a `{{VARIABLE}}` from the environment (or a secrets provider such as `{{vault.…}}`), which is resolved in the main process when the query runs. `{{variables}}` also work inside SQL, but they are substituted as text, so only use them for trusted values.

Results are never saved to the file. At most 1000 rows are shown per query.
