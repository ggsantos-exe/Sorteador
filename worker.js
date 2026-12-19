import { DurableObject } from 'cloudflare:workers'
import { pbkdf2Sync } from 'node:crypto'
import { Readable } from 'node:stream'
import { handlerFor } from './api.js'
import { schema } from './sorteio.js'

// Adapta o SQLite do Durable Object à interface usada pelo servidor Node.
function database(storage) {
  const sql = storage.sql
  sql.exec(schema)
  return {
    derive: (password, salt) => pbkdf2Sync(password, salt, 100000, 32, 'sha256'),
    transactionSync: work => storage.transactionSync(work),
    prepare(query) {
      return {
        all: (...params) => sql.exec(query, ...params).toArray(),
        get: (...params) => sql.exec(query, ...params).next().value,
        run: (...params) => ({changes:sql.exec(query, ...params).rowsWritten})
      }
    }
  }
}

const json = (body,status=200) => Response.json(body, {status, headers:{'Cache-Control':'no-store'}})

export class Familia extends DurableObject {
  constructor(ctx, env) {
    super(ctx,env)
    this.db = database(ctx.storage)
    this.handler = handlerFor(this.db, null, this.db.derive, env.ADMIN_KEY)
  }

  async fetch(request) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return json({error:'Origem inválida.'},403)

    const req = request.body ? Readable.fromWeb(request.body) : Readable.from([])
    req.headers = Object.fromEntries(request.headers)
    req.method = request.method
    req.url = url.pathname
    const headers = new Headers()
    let response
    await this.handler(req, {
      setHeader: (k,v) => headers.set(k,v),
      writeHead(status, values) {
        this.status = status
        for (const [k,v] of Object.entries(values)) headers.set(k,v)
      },
      end(body) { response = new Response(body, {status:this.status,headers}) }
    })
    return response
  }
}

export default {
  fetch(request,env) {
    const path = new URL(request.url).pathname
    if (path !== '/health' && !path.startsWith('/api/')) return new Response('Não encontrado',{status:404})
    return env.FAMILIA.getByName('familia').fetch(request)
  }
}
