import { DatabaseSync } from 'node:sqlite'
import { scryptSync } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import { schema } from './sorteio.js'
export * from './sorteio.js'

export function openDB(file = process.env.DB_PATH || 'data/familia.sqlite') {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true})
  const db = new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout = 5000;'+schema)
  db.derive = scryptSync
  return db
}
