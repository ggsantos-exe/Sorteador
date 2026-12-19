import { randomBytes, randomInt } from 'node:crypto'

export const schema = `
    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT UNIQUE NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, wishes TEXT DEFAULT '' NOT NULL,
      friend INTEGER UNIQUE REFERENCES people(id) CHECK(friend != id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, person INTEGER REFERENCES people(id), expires INTEGER
    );
    CREATE TABLE IF NOT EXISTS managed (
      child INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
      guardian INTEGER NOT NULL REFERENCES people(id) CHECK(guardian != child)
    );
    CREATE TABLE IF NOT EXISTS admin_sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS failures (
      person INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL, until_ms INTEGER NOT NULL
    );
`

export const normalize = name => name.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase()

function transaction(db, work) {
  if (db.transactionSync) return db.transactionSync(work)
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

export function register(db, name, reset = false, password = String(randomInt(100000,1000000)), guardian = null) {
  name = name.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 60) throw Error('Informe um nome de até 60 caracteres.')
  const login = normalize(name)
  const salt = randomBytes(16).toString('hex')
  const hash = db.derive(password, salt, 64)
  return transaction(db, () => {
    const person = db.prepare('SELECT id FROM people WHERE login=?').get(login)
    if (reset) {
      if (!person) throw Error('Nome não cadastrado.')
      if (db.prepare('SELECT 1 FROM managed WHERE child=?').get(person.id))
        throw Error('Este perfil usa o acesso do responsável.')
      db.prepare('UPDATE people SET salt=?, hash=? WHERE id=?').run(salt, hash, person.id)
      db.prepare('DELETE FROM sessions WHERE person=?').run(person.id)
      db.prepare('DELETE FROM failures WHERE person=?').run(person.id)
    } else {
      checkOpen(db)
      if (person) throw Error('Esse nome já foi cadastrado.')
      db.prepare('INSERT INTO people(name, login, salt, hash) VALUES(?,?,?,?)').run(name, login, salt, hash)
      if (guardian !== null) {
        const child = db.prepare('SELECT id FROM people WHERE login=?').get(login).id
        if (child === guardian || !db.prepare('SELECT 1 FROM people WHERE id=? AND id NOT IN (SELECT child FROM managed)').get(guardian))
          throw Error('Escolha um responsável com acesso próprio.')
        db.prepare('INSERT INTO managed(child,guardian) VALUES(?,?)').run(child,guardian)
        return null
      }
    }
    return password
  })
}

export function remove(db, name) {
  transaction(db, () => {
    checkOpen(db)
    const login = normalize(name)
    if (db.prepare('SELECT 1 FROM managed JOIN people ON people.id=guardian WHERE login=?').get(login))
      throw Error('Este participante ainda é responsável por outros perfis.')
    db.prepare('DELETE FROM sessions WHERE person IN (SELECT id FROM people WHERE login=?)').run(login)
    if (!db.prepare('DELETE FROM people WHERE login=?').run(login).changes)
      throw Error('Nome não cadastrado.')
  })
}

export function roster(db) {
  return db.prepare(`SELECT p.id, p.name AS nome, g.name AS responsavel, p.friend IS NOT NULL AS sorteado
    FROM people p LEFT JOIN managed m ON p.id=m.child LEFT JOIN people g ON m.guardian=g.id
    ORDER BY p.name COLLATE NOCASE`).all()
}

export function draw(db, expected) {
  transaction(db, () => {
    checkOpen(db)
    const people = roster(db)
    if (expected !== undefined && JSON.stringify(people) !== JSON.stringify(expected))
      throw Error('A lista mudou. Atualize o painel antes de sortear.')
    const ids = people.map(p => p.id)
    if (ids.length < 3) throw Error('Cadastre pelo menos 3 pessoas.')
    const guardians = new Map(db.prepare('SELECT child,guardian FROM managed').all().map(m=>[m.child,m.guardian]))
    const allowed = (a,b) => guardians.get(a) !== b
    // Só persiste a roda inteira, incluindo a última ligação, se todas forem válidas.
    let valid = false
    for (let attempt=0; attempt<1000 && !valid; attempt++) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = randomInt(i + 1)
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
      valid = ids.every((id,i) => allowed(id,ids[(i+1)%ids.length]))
    }
    if (!valid) throw Error('Não foi possível formar a roda com essas restrições. Revise a lista ou inclua mais pessoas.')
    const assign = db.prepare('UPDATE people SET friend=? WHERE id=?')
    ids.forEach((id, i) => assign.run(ids[(i + 1) % ids.length], id))
  })
}
