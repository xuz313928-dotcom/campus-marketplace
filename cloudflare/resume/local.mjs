import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import worker from './worker.mjs'

export function testEnv() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const DB = {prepare(sql) {
    const stmt = db.prepare(sql)
    return {bind(...args) {
      return {
        first: () => stmt.get(...args),
        all: () => ({results: stmt.all(...args)}),
        run: () => stmt.run(...args)
      }
    }}
  }}
  return {DB, ADMIN_HASH: createHash('sha256').update('local-only').digest('hex')}
}

if (import.meta.main) {
  const env = testEnv()
  createServer(async (req, res) => {
    const body = []
    for await (const chunk of req) body.push(chunk)
    const request = new Request('http://127.0.0.1:18476' + req.url, {
      method:req.method, headers:req.headers, body:body.length ? Buffer.concat(body) : undefined
    })
    const response = await worker.fetch(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }).listen(18476, '127.0.0.1')
}
