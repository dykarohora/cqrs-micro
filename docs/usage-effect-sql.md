# @effect/sql — 日本語技術ドキュメント

## 目次

1. [パッケージ概要と設計思想](#1-パッケージ概要と設計思想)
2. [インストールとセットアップ](#2-インストールとセットアップ)
3. [SqlClient — 基本クエリ実行](#3-sqlclient--基本クエリ実行)
4. [Statement — SQL の構築](#4-statement--sql-の構築)
5. [SqlSchema — 型安全な単一クエリ](#5-sqlschema--型安全な単一クエリ)
6. [SqlResolver — バッチ処理](#6-sqlresolver--バッチ処理)
7. [Model — ドメインモデル定義](#7-model--ドメインモデル定義)
8. [トランザクション管理](#8-トランザクション管理)
9. [Migrator — マイグレーション管理](#9-migrator--マイグレーション管理)
10. [高度な機能](#10-高度な機能)
11. [エラーハンドリング](#11-エラーハンドリング)

---

## 1. パッケージ概要と設計思想

### Effect エコシステムの中での位置づけ

`@effect/sql` は Effect エコシステムにおける SQL データベース抽象化レイヤーです。
データベース固有の実装（`@effect/sql-pg`、`@effect/sql-sqlite-node` 等）と連携し、
**型安全・関数型・コンポーザブル**な3つの柱でデータアクセス層を構築します。

```
@effect/sql           ← 共通インターフェース（本パッケージ）
  └─ @effect/sql-pg   ← PostgreSQL 実装
  └─ @effect/sql-sqlite-bun  ← SQLite（Bun）実装
  └─ @effect/sql-mysql2      ← MySQL 実装
  └─ @effect/sql-mssql       ← SQL Server 実装
```

### 3つの設計の柱

| 柱 | 内容 |
|---|---|
| **型安全** | `Schema` による入出力バリデーション。クエリの引数・戻り値が型で保護される |
| **関数型** | すべての操作が `Effect<A, E, R>` として表現される。副作用の合成が安全 |
| **コンポーザブル** | `Layer` でDI、`SqlResolver` でバッチ、トランザクションも Effect として合成可能 |

### 他の SQL ライブラリとの違い

| 比較点 | 従来の ORMs / クエリビルダー | @effect/sql |
|---|---|---|
| 実行結果 | `Promise<T>` | `Effect<T, SqlError>` |
| スキーマ | 独自デコレータ等 | `effect/Schema` と完全統合 |
| N+1 対策 | なし or 手動 join | `SqlResolver` で自動バッチ |
| トランザクション | コールバック or 手動 | `withTransaction` で Effect 合成 |
| DI | なし | `SqlClient` Tag を通じた Layer DI |

---

## 2. インストールとセットアップ

### インストール

```bash
npm install @effect/sql @effect/sql-pg
# または
npm install @effect/sql @effect/sql-sqlite-bun
```

### Layer を使ったクライアントの初期化

各データベース固有パッケージが `SqlClient` の `Layer` を提供します。
`Layer.provide` でアプリケーションに注入します。

```typescript
import { Layer } from "effect"
import { PgClient } from "@effect/sql-pg"

// PostgreSQL の場合
const DatabaseLive = PgClient.layer({
  host: "localhost",
  port: 5432,
  database: "mydb",
  username: "user",
  password: "password"
})

// アプリケーション全体に提供
const AppLive = MyApp.pipe(Layer.provide(DatabaseLive))
```

---

## 3. SqlClient — 基本クエリ実行

`SqlClient` は Effect の Context Tag として提供されます。
`yield* SqlClient` でインスタンスを取得し、テンプレートリテラルでクエリを記述します。

### テンプレートリテラルによるパラメータ化クエリ

補間された値は自動的にプリペアドステートメントのパラメータに変換されます。
SQL インジェクションの心配がありません。

```typescript
import { Effect } from "effect"
import { SqlClient } from "@effect/sql"

const findUser = (id: number) =>
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient

    // $1, ? 等のプレースホルダーは自動生成される
    const rows = yield* sql<{ id: number; name: string }>`
      SELECT id, name FROM users WHERE id = ${id}
    `
    return rows
  })
```

### `sql.unsafe()` — 動的なクエリ文字列

ユーザー入力を含まない、プログラムで生成した SQL 文字列を直接実行する場合に使います。

```typescript
const sql = yield* SqlClient.SqlClient

// 型パラメータで戻り値の行の型を指定
const result = yield* sql.unsafe<{ count: number }>(
  "SELECT count(*) as count FROM users"
)
```

### `sql.literal()` — リテラルフラグメント

SQL フラグメントを文字列からそのまま埋め込む場合（プレースホルダ化したくない場合）に使います。

```typescript
const orderBy = "created_at DESC"
const rows = yield* sql`
  SELECT * FROM posts ORDER BY ${sql.literal(orderBy)}
`
```

### `sql(columnName)` — 識別子エスケープ

テーブル名やカラム名を安全に埋め込む場合は文字列引数で呼び出します。

```typescript
const tableName = "users"
const rows = yield* sql`SELECT * FROM ${sql(tableName)}`
```

### `withoutTransforms()`

データベースドライバーがカラム名変換（snake_case → camelCase 等）を適用する場合、
変換を無効にした SqlClient のコピーを返します。

```typescript
const sql = (yield* SqlClient.SqlClient).withoutTransforms()
const rows = yield* sql`SELECT user_name FROM users`
// → rows[0].user_name（変換なし）
```

---

## 4. Statement — SQL の構築

`SqlClient`（および `Constructor` インターフェース）は、
SQL を動的に組み立てるための多数のヘルパーを提供します。

### `sql.insert()` — INSERT ヘルパー

オブジェクト（または配列）を渡すと列名とプレースホルダーを自動生成します。

```typescript
// 単一行の挿入
const helper = sql.insert({ name: "Alice", email: "alice@example.com" })
yield* sql`INSERT INTO users ${helper}`
// → INSERT INTO users (name, email) VALUES ($1, $2)

// RETURNING を連鎖させることも可能
yield* sql`INSERT INTO users ${helper.returning("*")}`
```

### `sql.update()` — 単一行 UPDATE ヘルパー

```typescript
// omit で除外するカラムを指定（主キー等）
const helper = sql.update({ id: 1, name: "Bob", email: "bob@example.com" }, ["id"])
yield* sql`UPDATE users SET ${helper} WHERE id = ${id}`
// → UPDATE users SET name = $1, email = $2 WHERE id = $3
```

### `sql.updateValues()` — 複数行 UPDATE ヘルパー

> **注意**: SQLite では非対応です。

```typescript
const helper = sql.updateValues(
  [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }],
  "new_values"
)
yield* sql`
  UPDATE users SET name = new_values.name
  FROM ${helper}
  WHERE users.id = new_values.id
`
```

### `sql.in()` — IN 句

```typescript
const ids = [1, 2, 3]

// カラム指定あり → WHERE id IN ($1, $2, $3)
yield* sql`SELECT * FROM users WHERE ${sql.in("id", ids)}`

// 値のみ → IN ($1, $2, $3)
yield* sql`SELECT * FROM users WHERE id IN (${sql.in(ids)})`
```

### `sql.and()` / `sql.or()` — 複合条件

```typescript
const conditions = [
  sql`name = ${"Alice"}`,
  sql`age > ${18}`
]

yield* sql`SELECT * FROM users WHERE ${sql.and(conditions)}`
// → WHERE (name = $1 AND age > $2)

yield* sql`SELECT * FROM users WHERE ${sql.or(conditions)}`
// → WHERE (name = $1 OR age > $2)
```

### `sql.csv()` — カンマ区切り値

ORDER BY や GROUP BY に便利です。

```typescript
const cols = ["name", "created_at"]
yield* sql`SELECT * FROM users ORDER BY ${sql.csv(cols)}`
// → ORDER BY name, created_at

// プレフィックス付き
yield* sql`SELECT * FROM users ${sql.csv("ORDER BY", cols)}`
```

### `sql.onDialect()` / `sql.onDialectOrElse()` — DB 方言対応

実行時に接続先の DB 方言に応じて異なる SQL を返します。

```typescript
const result = sql.onDialect({
  pg: () => sql`SELECT gen_random_uuid()`,
  sqlite: () => sql`SELECT lower(hex(randomblob(16)))`,
  mysql: () => sql`SELECT UUID()`,
  mssql: () => sql`SELECT NEWID()`,
  clickhouse: () => sql`SELECT generateUUIDv4()`
})

// 未対応方言にフォールバック
const currentTimestamp = sql.onDialectOrElse({
  pg: () => sql.literal("NOW()"),
  mysql: () => sql.literal("NOW()"),
  orElse: () => sql.literal("CURRENT_TIMESTAMP")
})
```

### Statement の実行バリアント

`Statement<A>` は `Effect<ReadonlyArray<A>, SqlError>` でもありますが、
追加の実行モードを持ちます。

| プロパティ | 型 | 説明 |
|---|---|---|
| `stmt` 自体 | `Effect<ReadonlyArray<A>, SqlError>` | デフォルト実行 |
| `.stream` | `Stream<A, SqlError>` | ストリームとして取得 |
| `.values` | `Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError>` | 行を配列の配列で取得 |
| `.raw` | `Effect<unknown, SqlError>` | ドライバー生の結果 |
| `.withoutTransform` | `Effect<ReadonlyArray<A>, SqlError>` | 変換なしで実行 |
| `.unprepared` | `Effect<ReadonlyArray<A>, SqlError>` | プリペアドステートメントを使わずに実行 |

```typescript
// ストリームとして消費（大量データに有効）
yield* sql<{ id: number }>`SELECT id FROM users`.stream.pipe(
  Stream.runForEach((row) => Effect.log(`id: ${row.id}`))
)
```

---

## 5. SqlSchema — 型安全な単一クエリ

`SqlSchema` は `effect/Schema` と統合し、クエリの入出力をバリデーション込みで実行する
高レベル API です。リクエストのエンコードと結果のデコードを自動的に行います。

### `findAll` — 複数行取得

```typescript
import { SqlSchema, SqlClient } from "@effect/sql"
import { Schema, Effect } from "effect"

const UserSchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  email: Schema.String
})

const findUsers = SqlSchema.findAll({
  Request: Schema.Struct({ name: Schema.String }),
  Result: UserSchema,
  execute: (req) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT * FROM users WHERE name LIKE ${`%${req.name}%`}`
    })
})

// 使用例
const users = yield* findUsers({ name: "Alice" })
// users: ReadonlyArray<{ id: number; name: string; email: string }>
```

### `findOne` — 0 or 1 行取得

存在しない場合は `Option.none()` を返します。

```typescript
const findUserById = SqlSchema.findOne({
  Request: Schema.Number,
  Result: UserSchema,
  execute: (id) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT * FROM users WHERE id = ${id}`
    })
})

const maybeUser = yield* findUserById(42)
// maybeUser: Option<{ id: number; name: string; email: string }>
```

### `single` — 必ず 1 行取得

存在しない場合は `NoSuchElementException` で失敗します。

```typescript
const getUser = SqlSchema.single({
  Request: Schema.Number,
  Result: UserSchema,
  execute: (id) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT * FROM users WHERE id = ${id}`
    })
})

// 見つからない場合は Effect が NoSuchElementException でfailする
const user = yield* getUser(42)
```

### `void` — 結果を破棄

INSERT/UPDATE/DELETE 等、戻り値が不要な場合に使います。

```typescript
const deleteUser = SqlSchema.void({
  Request: Schema.Number,
  execute: (id) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`DELETE FROM users WHERE id = ${id}`
    })
})

yield* deleteUser(42) // Effect<void, E | ParseError, R>
```

---

## 6. SqlResolver — バッチ処理

### N+1 問題と Resolver

複数のエンティティに関連データをそれぞれ取得するような処理は、
ループの中でクエリを発行すると N+1 問題（N 件のデータに対し N 回のクエリ）が発生します。

`SqlResolver` は Effect の `RequestResolver` を利用し、
**個別のリクエストを自動的にバッチにまとめて1回のクエリ**として実行します。

```
個別リクエスト:
  findUser(1), findUser(2), findUser(3) → 3回のクエリ

SqlResolver:
  findUser(1), findUser(2), findUser(3) → 1回のクエリ (WHERE id IN (1, 2, 3))
```

### `ordered` — 順序保証バッチ

結果の長さがリクエスト数と一致し、同じ順序であることを前提とします。
不一致の場合は `ResultLengthMismatch` エラーになります。

```typescript
import { SqlResolver, SqlClient } from "@effect/sql"
import { Schema, Effect } from "effect"

const getUserResolver = yield* SqlResolver.ordered("GetUser", {
  Request: Schema.Number,          // 入力: ユーザーID
  Result: UserSchema,              // 出力: Userオブジェクト
  execute: (ids) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      // ids は Number[] — まとめて IN クエリで取得
      return yield* sql`
        SELECT * FROM users WHERE id IN (${sql.in(ids)})
        ORDER BY array_position(ARRAY[${sql.in(ids)}], id)
      `
    })
})

// execute() で個別呼び出し — 自動的にバッチされる
const user = yield* getUserResolver.execute(42)
```

### `grouped` — グルーピングバッチ

1つのリクエストに対して複数の結果を返す場合（1対多）に使います。
`RequestGroupKey` と `ResultGroupKey` でグループキーを指定します。

```typescript
const getPostsByUserResolver = yield* SqlResolver.grouped("GetPostsByUser", {
  Request: Schema.Number,          // 入力: ユーザーID
  Result: PostSchema,              // 出力: Post オブジェクト
  RequestGroupKey: (userId) => userId,
  ResultGroupKey: (post) => post.userId,
  execute: (userIds) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT * FROM posts WHERE user_id IN (${sql.in(userIds)})`
    })
})

const posts = yield* getPostsByUserResolver.execute(1)
// posts: Array<Post>（userId === 1 の投稿一覧）
```

### `findById` — ID でバッチ取得

リクエストが ID で、結果がその ID を含む場合に使います。
見つからない場合は `Option.none()` を返します。

```typescript
const findUserByIdResolver = yield* SqlResolver.findById("FindUserById", {
  Id: Schema.Number,
  Result: UserSchema,
  ResultId: (user) => user.id,     // 結果からIDを抽出する関数
  execute: (ids) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT * FROM users WHERE id IN (${sql.in(ids)})`
    })
})

const maybeUser = yield* findUserByIdResolver.execute(42)
// maybeUser: Option<User>
```

### `void` — 副作用バッチ

複数のリクエストをバッチ実行し、結果を返さない場合に使います。

```typescript
const deleteUsersResolver = yield* SqlResolver.void("DeleteUser", {
  Request: Schema.Number,
  execute: (ids) =>
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`DELETE FROM users WHERE id IN (${sql.in(ids)})`
    })
})
```

### `Effect.withRequestCaching` との組み合わせ

リゾルバーはリクエストキャッシュと組み合わせることで、
同一 Effect 内での重複リクエストを自動的に排除できます。

```typescript
const program = Effect.withRequestCaching(true)(
  Effect.all([
    findUserByIdResolver.execute(1),
    findUserByIdResolver.execute(1), // 同じIDは1回のリクエストにまとめられる
    findUserByIdResolver.execute(2)
  ])
)
// → WHERE id IN (1, 2) が1回だけ実行される
```

---

## 7. Model — ドメインモデル定義

`Model` モジュールは `@effect/experimental/VariantSchema` を活用し、
**1つのクラス定義からデータベース用・JSON API 用の複数のスキーマバリアント**を生成します。

### `Model.Class` — スキーマバリアントの一元管理

```typescript
import { Model } from "@effect/sql"
import { Schema } from "effect"

// ブランド型のID
export const UserId = Schema.Number.pipe(Schema.brand("UserId"))
export type UserId = Schema.Schema.Type<typeof UserId>

export class User extends Model.Class<User>("User")({
  id: Model.Generated(UserId),           // DBが生成: SELECT/UPDATE/JSON のみ
  name: Schema.NonEmptyTrimmedString,    // 全バリアントに存在
  email: Schema.String,
  passwordHash: Model.Sensitive(Schema.String), // JSON バリアントから除外
  createdAt: Model.DateTimeInsertFromDate,  // INSERT 時に自動設定、UPDATEから除外
  updatedAt: Model.DateTimeUpdateFromDate   // INSERT/UPDATE 時に自動設定
}) {}

// 生成されるバリアント
User              // select: SELECT 結果の型
User.insert       // insert: INSERT 時の型（id/createdAt等は省略可）
User.update       // update: UPDATE 時の型
User.json         // json: JSON API 用（Sensitive フィールドなし）
User.jsonCreate   // jsonCreate: 作成 API 用
User.jsonUpdate   // jsonUpdate: 更新 API 用
```

### フィールドヘルパー一覧

| ヘルパー | select | insert | update | json | 説明 |
|---|---|---|---|---|---|
| `Generated(S)` | ✓ | — | ✓ | ✓ | DB が生成するカラム（主キー等）|
| `GeneratedByApp(S)` | ✓ | ✓ | ✓ | ✓ | アプリが生成（JSON API では不要）|
| `Sensitive(S)` | ✓ | ✓ | ✓ | — | JSON に含めない機密データ |
| `FieldOption(S)` | nullable | nullable | nullable | optional | NULL 許容フィールド |
| `DateTimeInsert` | ✓ | 自動(UTC文字列) | — | ✓ | 挿入時刻を自動セット（文字列型DB）|
| `DateTimeInsertFromDate` | ✓ | 自動(Date型) | — | ✓ | 挿入時刻を自動セット（Date型DB）|
| `DateTimeUpdate` | ✓ | 自動 | 自動 | ✓ | 挿入・更新時刻を自動セット |
| `DateTimeUpdateFromDate` | ✓ | 自動 | 自動 | ✓ | 上記の Date 型版 |
| `JsonFromString(S)` | JSON解析 | JSON解析 | JSON解析 | ✓ | DB では文字列、アプリではオブジェクト |
| `BooleanFromNumber` | — | — | — | — | 0/1 を boolean に変換 |

### `makeRepository` — CRUD 自動生成

```typescript
import { Model, SqlClient } from "@effect/sql"

const userRepo = yield* Model.makeRepository(User, {
  tableName: "users",
  spanPrefix: "UserRepository",
  idColumn: "id"
})

// 生成されるメソッド
// userRepo.insert(insert: User["insert"]["Type"]) => Effect<User>
// userRepo.insertVoid(insert: User["insert"]["Type"]) => Effect<void>
// userRepo.update(update: User["update"]["Type"]) => Effect<User>
// userRepo.updateVoid(update: User["update"]["Type"]) => Effect<void>
// userRepo.findById(id: UserId) => Effect<Option<User>>
// userRepo.delete(id: UserId) => Effect<void>

// 使用例
const newUser = yield* userRepo.insert({
  name: "Alice",
  email: "alice@example.com",
  passwordHash: "hashed_password"
  // id, createdAt, updatedAt は自動設定
})
```

### `makeDataLoaders` — バッチ処理込みリポジトリ

`makeRepository` の代わりに `makeDataLoaders` を使うと、
挿入や取得が自動的にバッチ処理されます（`window` で集約時間を指定）。

```typescript
const userLoaders = yield* Model.makeDataLoaders(User, {
  tableName: "users",
  spanPrefix: "UserRepository",
  idColumn: "id",
  window: "10 millis",   // この時間内のリクエストをバッチにまとめる
  maxBatchSize: 100
})

// 複数の findById が自動バッチされる
const [user1, user2] = yield* Effect.all([
  userLoaders.findById(UserId.make(1)),
  userLoaders.findById(UserId.make(2))
])
// → SELECT * FROM users WHERE id IN (1, 2) が1回実行される
```

---

## 8. トランザクション管理

### `sql.withTransaction()` の基本

`withTransaction` に渡した `Effect` の中で実行されるすべての SQL クエリが
同一トランザクション内で実行されます。

```typescript
const transferFunds = (fromId: number, toId: number, amount: number) =>
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient

    return yield* sql.withTransaction(
      Effect.gen(function*() {
        yield* sql`
          UPDATE accounts SET balance = balance - ${amount}
          WHERE id = ${fromId}
        `
        yield* sql`
          UPDATE accounts SET balance = balance + ${amount}
          WHERE id = ${toId}
        `
      })
    )
    // Effect が失敗した場合は自動的に ROLLBACK
    // 成功した場合は自動的に COMMIT
  })
```

### ネストしたトランザクション（セーブポイント）

`withTransaction` をネストすると、内側の呼び出しは自動的にセーブポイントを使用します。
内側が失敗しても外側のトランザクションは継続できます。

```typescript
const outerTransaction = sql.withTransaction(
  Effect.gen(function*() {
    yield* sql`INSERT INTO logs ${sql.insert({ message: "start" })}`

    // 内側は SAVEPOINT effect_sql_1 を使用
    yield* sql.withTransaction(
      Effect.gen(function*() {
        yield* sql`INSERT INTO users ${sql.insert({ name: "Alice" })}`
        // ここが失敗しても ROLLBACK TO SAVEPOINT effect_sql_1 で内側のみ巻き戻し
      })
    ).pipe(Effect.ignore)

    yield* sql`INSERT INTO logs ${sql.insert({ message: "end" })}`
    // 外側の COMMIT は成功する
  })
)
```

---

## 9. Migrator — マイグレーション管理

### マイグレーションファイルの命名規則

マイグレーションファイルは `{id}_{name}.ts` または `{id}_{name}.js` の形式で命名します。
`id` は昇順の整数、`name` は説明的な名前を使います。

```
migrations/
  0001_create_users.ts
  0002_add_email_index.ts
  0003_create_posts.ts
```

### マイグレーションファイルの内容

デフォルトエクスポートとして `Effect<void, unknown, SqlClient>` を返します。

```typescript
// migrations/0001_create_users.ts
import { SqlClient } from "@effect/sql"
import { Effect } from "effect"

export default Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `
})
```

### `Migrator.make()` による実行

```typescript
import { Migrator } from "@effect/sql"
import { PgMigrator } from "@effect/sql-pg"
import { Effect, Layer } from "effect"

// fromGlob を使う場合（Vite / ESBuild のグロブインポート）
const MigratorLive = PgMigrator.layer({
  loader: Migrator.fromGlob(
    import.meta.glob("./migrations/*.ts")
  ),
  schemaDirectory: "src/migrations" // オプション: スキーマダンプ先
})

// fromRecord を使う場合（静的インポート）
import * as migration0001 from "./migrations/0001_create_users.js"

const MigratorLive = PgMigrator.layer({
  loader: Migrator.fromRecord({
    "0001_create_users": migration0001.default
  })
})
```

### ローダー一覧

| 関数 | 用途 |
|---|---|
| `Migrator.fromGlob(glob)` | Vite / ESBuild のグロブインポート（`import.meta.glob`）|
| `Migrator.fromBabelGlob(glob)` | Babel のグロブインポート形式 |
| `Migrator.fromRecord(record)` | `"0001_name": Effect` の形式のレコード |

マイグレーション実行状況は `effect_sql_migrations` テーブル（デフォルト）で管理されます。
重複実行防止のためにロックが使用されます。

---

## 10. 高度な機能

### SqlStream — バックプレッシャー対応ストリーム

`SqlStream.asyncPauseResume` は、カーソルベースのストリーミングを実装する際に
バックプレッシャーを適切に処理するためのユーティリティです。

ダウンストリームが処理できる速度に合わせてデータソース側の取得を一時停止・再開します。

```typescript
import { SqlStream } from "@effect/sql"
import { Stream } from "effect"

const cursorStream = SqlStream.asyncPauseResume(
  (emit) => {
    // カーソルや外部ストリームを登録
    const cursor = db.cursor("SELECT * FROM large_table")

    cursor.on("data", (row) => emit.single(row))
    cursor.on("end", () => emit.end())
    cursor.on("error", (err) => emit.fail(err))

    return {
      // バッファが満杯になったら一時停止
      onPause: Effect.sync(() => cursor.pause()),
      // バッファに空きができたら再開
      onResume: Effect.sync(() => cursor.resume()),
      // ストリームが中断された場合
      onInterrupt: Effect.sync(() => cursor.destroy())
    }
  },
  /* bufferSize */ 16 // デフォルト: 2
)
```

### SqlEventJournal — イベントソーシング永続化

`SqlEventJournal` は `@effect/experimental/EventJournal` のバックエンドとして、
イベントを SQL データベースに永続化します。

```typescript
import { SqlEventJournal } from "@effect/sql"
import { EventJournal } from "@effect/experimental"
import { Layer } from "effect"

// SqlEventJournal.make() で EventJournal.EventJournal サービスを生成
const EventJournalLive = Layer.effect(
  EventJournal.EventJournal,
  SqlEventJournal.make({
    entryTable: "effect_event_journal",  // デフォルト
    remotesTable: "effect_event_remotes" // デフォルト
  })
)
```

テーブルは自動的に作成されます（`effect_event_journal` と `effect_event_remotes`）。

### SqlPersistedQueue — ジョブキュー

`SqlPersistedQueue` は `@effect/experimental/PersistedQueue` のバックエンドとして、
ジョブを SQL テーブルに永続化します。

アプリケーションの再起動をまたいでジョブが消えません。
Worker のロックとリトライ機能が組み込まれています。

```typescript
import { SqlPersistedQueue } from "@effect/sql"
import { PersistedQueue } from "@effect/experimental"
import { Layer } from "effect"

// Layer として提供
const QueueStoreLive = SqlPersistedQueue.layerStore({
  tableName: "effect_queue",         // デフォルト
  pollInterval: "1 second",          // デフォルト: 1000ms
  lockRefreshInterval: "30 seconds", // デフォルト: 30s
  lockExpiration: "2 minutes"        // デフォルト: 2分
})

// PersistedQueue と組み合わせて使用
const queue = yield* PersistedQueue.make(MyJobSchema, {
  name: "my-job-queue",
  maxAttempts: 3,
  worker: (job) => processJob(job)
})
```

複数ワーカーが同じキューを処理する場合、
`FOR UPDATE SKIP LOCKED`（PostgreSQL）や同等の仕組みで競合を防ぎます。

---

## 11. エラーハンドリング

### エラー型

`@effect/sql` は2種類のエラーを定義しています。

#### `SqlError`

データベース接続エラーやクエリ実行エラーをラップします。

```typescript
import { SqlError } from "@effect/sql"

const program = sql`SELECT * FROM users`.pipe(
  Effect.catchTag("SqlError", (error) => {
    console.error("SQL Error:", error.message, error.cause)
    return Effect.fail(new MyAppError("Database unavailable"))
  })
)
```

#### `ResultLengthMismatch`

`SqlResolver.ordered` でリクエスト数と結果数が一致しない場合に発生します。

```typescript
import { SqlError } from "@effect/sql"

const program = getUserResolver.execute(42).pipe(
  Effect.catchTag("ResultLengthMismatch", (error) => {
    console.error(`Expected ${error.expected} results, got ${error.actual}`)
    return Effect.fail(new NotFoundError())
  })
)
```

### Effect のエラー型としての安全なハンドリング

すべてのエラーは `Effect` の型パラメータ `E` に現れるため、
TypeScript の型システムがハンドリング漏れを検出します。

```typescript
import { SqlError, SqlClient } from "@effect/sql"
import { Effect, Schema } from "effect"

const safeGetUser = (id: number): Effect.Effect<User, never> =>
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    const rows = yield* sql<User>`SELECT * FROM users WHERE id = ${id}`
    return rows[0]
  }).pipe(
    // SqlError と ParseError を両方処理
    Effect.catchAll(() => Effect.die(new Error("Unexpected DB error")))
  )

// SqlSchema を使う場合は ParseError も型に含まれる
const getUser = SqlSchema.single({
  Request: Schema.Number,
  Result: UserSchema,
  execute: (id) => /* ... */
})
// 型: (id: number) => Effect<User, SqlError | ParseError | NoSuchElementException, SqlClient>
```

### `MigrationError` ハンドリング

マイグレーション失敗時は `MigrationError` が発生します。

```typescript
import { Migrator } from "@effect/sql"

yield* runMigrations.pipe(
  Effect.catchTag("MigrationError", (error) => {
    switch (error.reason) {
      case "failed":
        return Effect.die(new Error(`Migration failed: ${error.message}`))
      case "locked":
        // 他のインスタンスがマイグレーション中 → 待機して続行
        return Effect.log("Migrations already running, skipping")
      case "duplicates":
        return Effect.die(new Error("Duplicate migration IDs found"))
      default:
        return Effect.fail(error)
    }
  })
)
```

---

## 付録: 主要な型シグネチャ早見表

```typescript
// SqlClient
interface SqlClient extends Constructor {
  withoutTransforms(): this
  withTransaction<R, E, A>(self: Effect<A, E, R>): Effect<A, E | SqlError, R>
  reactive(keys, effect): Stream<A, E, R>
}

// Statement
interface Statement<A> extends Fragment, Effect<ReadonlyArray<A>, SqlError> {
  readonly stream: Stream<A, SqlError>
  readonly values: Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError>
  readonly raw: Effect<unknown, SqlError>
  readonly withoutTransform: Effect<ReadonlyArray<A>, SqlError>
  readonly unprepared: Effect<ReadonlyArray<A>, SqlError>
}

// SqlSchema
SqlSchema.findAll({ Request, Result, execute }) // => (req) => Effect<ReadonlyArray<A>>
SqlSchema.findOne({ Request, Result, execute }) // => (req) => Effect<Option<A>>
SqlSchema.single({ Request, Result, execute })  // => (req) => Effect<A, ... | NoSuchElementException>
SqlSchema.void({ Request, execute })            // => (req) => Effect<void>

// SqlResolver
SqlResolver.ordered(tag, { Request, Result, execute })    // => Effect<SqlResolver<T, I, A, ...>>
SqlResolver.grouped(tag, { Request, Result, RequestGroupKey, ResultGroupKey, execute })
SqlResolver.findById(tag, { Id, Result, ResultId, execute })
SqlResolver.void(tag, { Request, execute })

// Model
Model.Generated(schema)          // DB生成フィールド
Model.Sensitive(schema)          // JSON除外フィールド
Model.FieldOption(schema)        // NULL許容フィールド
Model.DateTimeInsertFromDate     // 挿入時刻自動セット
Model.DateTimeUpdateFromDate     // 挿入・更新時刻自動セット
Model.JsonFromString(schema)     // DB文字列 ↔ オブジェクト
Model.makeRepository(Model, { tableName, spanPrefix, idColumn })
Model.makeDataLoaders(Model, { tableName, spanPrefix, idColumn, window })

// Migrator
Migrator.fromGlob(glob)
Migrator.fromRecord(record)
Migrator.make({ dumpSchema? })({ loader, table?, schemaDirectory? })
```

---

*このドキュメントは `@effect/sql` のソースコードを基に作成されました。*
*最新の API については公式ソースコードを参照してください。*

