import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { PGlite, types } from "@electric-sql/pglite"

/** O mínimo do ambiente Supabase de que as migrations dependem: papéis, auth.users e auth.uid(). */
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  -- O Supabase concede tudo por padrão em objetos novos; reproduzir isso testa os REVOKEs.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique,
    password text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
`

export async function createDb(dataDir?: string) {
  const db = new PGlite({
    dataDir,
    parsers: { [types.DATE]: (v: string) => v, [types.NUMERIC]: (v: string) => Number(v) },
  })
  const exists = await db.query("select 1 from pg_namespace where nspname = 'auth'")
  if (exists.rows.length === 0) {
    await db.exec(SUPABASE_STUB)
    const dir = join(import.meta.dirname, "../supabase/migrations")
    for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, file), "utf8"))
  }
  return db
}

/** Executa como o usuário autenticado, com RLS valendo, igual ao PostgREST. */
export async function asUser<T = Record<string, unknown>>(db: PGlite, userId: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.sub', $1, true)", [userId ?? ""])
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`)
    return tx.query<T>(sql, params)
  })
}
