import { createServer } from 'node:http'
import { openDB } from './db.js'
import { handlerFor } from './api.js'
export { handlerFor }

if (import.meta.main) {
  if (!process.env.SITE_ORIGIN) throw Error('Defina SITE_ORIGIN conforme o README.')
  createServer(handlerFor(openDB(), new URL(process.env.SITE_ORIGIN).origin)).listen(Number(process.env.PORT || 3000))
}
