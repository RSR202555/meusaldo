/**
 * Backend local só para desenvolvimento e verificação: imita a parte do Supabase que o app usa
 * (Auth + REST) sobre PostgreSQL embarcado, com as MESMAS migrations e a RLS valendo.
 * Escuta apenas em 127.0.0.1. Não é seguro nem completo: nunca use com dados reais.
 */
import { createServer, type IncomingMessage } from "node:http"
import { asUser, createDb } from "./db.ts"

const db = await createDb(process.env.LOCAL_DB_DIR)
const PORT = Number(process.env.LOCAL_API_PORT ?? 54321)
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url")
const ident = (name: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Object.assign(new Error(`nome inválido: ${name}`), { status: 400 }); return `"${name}"` }
const fail = (status: number, code: string, message = code) => Object.assign(new Error(message), { status, code })

interface User { id: string; email: string; raw_user_meta_data: object }
const publicUser = (u: User) => ({ id: u.id, email: u.email, aud: "authenticated", role: "authenticated", user_metadata: u.raw_user_meta_data, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" })
const session = (u: User) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, exp, role: "authenticated" })}.local`, refresh_token: u.id, token_type: "bearer", expires_in: 3600, expires_at: exp, user: publicUser(u) }
}
const subject = (req: IncomingMessage): string | null => {
  try { return JSON.parse(Buffer.from(req.headers.authorization!.split(".")[1]!, "base64url").toString()).sub ?? null } catch { return null }
}
const findUser = async (where: string, params: unknown[]) => (await db.query<User>(`select * from auth.users where ${where}`, params)).rows[0]

async function auth(path: string, method: string, url: URL, body: any, req: IncomingMessage) {
  if (path === "signup") {
    if (await findUser("email=$1", [body.email])) throw fail(422, "user_already_exists")
    return session((await db.query<User>("insert into auth.users (email, password, raw_user_meta_data) values ($1,$2,$3) returning *", [body.email, body.password, body.data ?? {}])).rows[0]!)
  }
  if (path === "token") {
    const user = url.searchParams.get("grant_type") === "password" ? await findUser("email=$1 and password=$2", [body.email, body.password]) : await findUser("id=$1", [body.refresh_token])
    if (!user) throw fail(400, "invalid_credentials")
    return session(user)
  }
  if (path === "user") {
    const id = subject(req)
    if (method === "PUT" && body.password) await db.query("update auth.users set password=$1 where id=$2", [body.password, id])
    return publicUser((await findUser("id=$1", [id]))!)
  }
  return {} // logout, recover
}

const OPS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ilike" }
async function rest(name: string, method: string, url: URL, body: any, req: IncomingMessage) {
  const params: unknown[] = [], where: string[] = []
  const param = (v: unknown) => `$${params.push(v)}`
  let source: string
  if (name.startsWith("rpc/")) source = `${ident(name.slice(4))}(${Object.entries(body).map(([k, v]) => `${ident(k)} => ${param(v)}`).join(", ")})`
  else source = ident(name)
  for (const [key, value] of url.searchParams) {
    if (["select", "order", "limit", "offset", "columns"].includes(key)) continue
    const dot = value.indexOf("."), op = value.slice(0, dot), arg = value.slice(dot + 1)
    if (op === "in") where.push(`${ident(key)}::text = any(${param(arg.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")))}::text[])`)
    else where.push(`${ident(key)} ${OPS[op]!} ${param(op === "ilike" ? arg.replaceAll("*", "%") : arg)}`)
  }
  const filter = where.length ? ` where ${where.join(" and ")}` : ""
  const order = url.searchParams.get("order")?.split(",").map((o) => { const [c, dir] = o.split("."); return `${ident(c!)} ${dir === "desc" ? "desc nulls first" : "asc"}` }).join(", ")
  const user = subject(req)
  if (method === "POST" && !name.startsWith("rpc/")) {
    const rows: Record<string, unknown>[] = Array.isArray(body) ? body : [body], columns = Object.keys(rows[0]!)
    await asUser(db, user, `insert into ${source} (${columns.map(ident)}) values ${rows.map((r) => `(${columns.map((c) => param(r[c] ?? null))})`)}`, params)
    return { status: 201 }
  }
  if (method === "PATCH") { await asUser(db, user, `update ${source} set ${Object.entries(body).map(([k, v]) => `${ident(k)}=${param(v)}`)}${filter}`, params); return { status: 204 } }
  if (method === "DELETE") { await asUser(db, user, `delete from ${source}${filter}`, params); return { status: 204 } }
  const total = [...params]
  const offset = Number(url.searchParams.get("offset") ?? 0), limit = url.searchParams.get("limit")
  const { rows } = await asUser(db, user, `select * from ${source}${filter}${order ? ` order by ${order}` : ""}${limit ? ` limit ${Number(limit)}` : ""} offset ${offset}`, params)
  const count = req.headers.prefer?.includes("count=exact") ? (await asUser<{ c: number }>(db, user, `select count(*)::int c from ${source}${filter}`, total)).rows[0]!.c : "*"
  return { status: 200, data: req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] : rows, range: `${offset}-${offset + rows.length - 1}/${count}` }
}

createServer(async (req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization", "access-control-allow-methods": "*", "access-control-expose-headers": "*" }
  const send = (status: number, data?: unknown, headers = {}) => { res.writeHead(status, { ...cors, "content-type": "application/json", ...headers }); res.end(data === undefined ? undefined : JSON.stringify(data)) }
  if (req.method === "OPTIONS") return send(204)
  try {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const text = Buffer.concat(chunks).toString(), body = text ? JSON.parse(text) : {}, url = new URL(req.url!, "http://local")
    if (url.pathname.startsWith("/auth/v1/")) return send(200, await auth(url.pathname.slice(9), req.method!, url, body, req))
    const r = await rest(url.pathname.slice(9), req.method!, url, body, req)
    send(r.status, r.data, r.range ? { "content-range": r.range } : {})
  } catch (e) {
    const err = e as { status?: number; code?: string; message: string }
    console.error(req.method, req.url, err.message)
    send(err.status ?? 400, { code: err.code, error_code: err.code, message: err.message, msg: err.message })
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Backend local em http://127.0.0.1:${PORT}`))
