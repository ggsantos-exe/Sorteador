import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomInt, scryptSync } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export function openDB(file = process.env.DB_PATH || 'data/familia.sqlite') {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true})
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT UNIQUE NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, wishes TEXT DEFAULT '' NOT NULL,
      friend INTEGER UNIQUE REFERENCES people(id) CHECK(friend != id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, person INTEGER REFERENCES people(id), expires INTEGER
    );
  `)
  return db
}

export const normalize = name => name.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase()

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function checkOpen(db) {
  if (db.prepare('SELECT 1 FROM people WHERE friend IS NOT NULL').get())
    throw Error('Sorteio já realizado. A lista está fechada.')
}

export function register(db, name, reset = false, password = randomBytes(9).toString('base64url')) {
  name = name.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 60) throw Error('Informe um nome de até 60 caracteres.')
  const login = normalize(name)
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64)
  return transaction(db, () => {
    const person = db.prepare('SELECT id FROM people WHERE login=?').get(login)
    if (reset) {
      if (!person) throw Error('Nome não cadastrado.')
      db.prepare('UPDATE people SET salt=?, hash=? WHERE id=?').run(salt, hash, person.id)
      db.prepare('DELETE FROM sessions WHERE person=?').run(person.id)
    } else {
      checkOpen(db)
      if (person) throw Error('Esse nome já foi cadastrado.')
      db.prepare('INSERT INTO people(name, login, salt, hash) VALUES(?,?,?,?)').run(name, login, salt, hash)
    }
    return password
  })
}

export function remove(db, name) {
  transaction(db, () => {
    checkOpen(db)
    const login = normalize(name)
    db.prepare('DELETE FROM sessions WHERE person IN (SELECT id FROM people WHERE login=?)').run(login)
    if (!db.prepare('DELETE FROM people WHERE login=?').run(login).changes)
      throw Error('Nome não cadastrado.')
  })
}

export function draw(db) {
  transaction(db, () => {
    checkOpen(db)
    const ids = db.prepare('SELECT id FROM people').all().map(p => p.id)
    if (ids.length < 3) throw Error('Cadastre pelo menos 3 pessoas.')
    // Uma roda aleatória garante um destinatário por pessoa, sem pares recíprocos.
    for (let i = ids.length - 1; i > 0; i--) {
      const j = randomInt(i + 1)
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    const assign = db.prepare('UPDATE people SET friend=? WHERE id=?')
    ids.forEach((id, i) => assign.run(ids[(i + 1) % ids.length], id))
  })
}
