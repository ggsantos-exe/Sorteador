import { createServer } from 'node:http'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { normalize, openDB } from './db.js'

const derive = promisify(scrypt)
const digest = token => createHash('sha256').update(token).digest('hex')
const profile = ({name, wishes, friend}) => ({name, wishes, ready: friend != null})

export function handlerFor(db, origin) {
  const attempts = new Map()
  let active = 0
  return async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, {'Content-Type':'application/json', 'Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    try {
      if (req.headers.origin && origin && req.headers.origin !== origin)
        return send(403, {error:'Origem inválida.'})
      if (origin) res.setHeader('Access-Control-Allow-Origin', origin)
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT')
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
        return send(204)
      }
      const route = req.method + ' ' + req.url
      if (route === 'GET /health') return send(200, {ok:true})
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 8192) return send(413, {error:'Texto muito longo.'})
      }
      const bad = () => send(400, {error:'Confira os dados informados.'})
      let body
      try { body = JSON.parse(raw || '{}') } catch { return bad() }
      const now = Date.now()
      if (route === 'POST /api/login') {
        const {name, password} = body ?? {}
        if (typeof name !== 'string' || typeof password !== 'string' || name.length > 60 || password.length > 128) return bad()
        const login = normalize(name)
        for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key)
        const rate = attempts.get(login) || {count:0, until:now+60000}
        if (rate.count >= 8 || active >= 4 || attempts.size >= 1000)
          return send(429, {error:'Muitas tentativas. Aguarde um minuto.'})
        rate.count++
        attempts.set(login, rate)
        const person = db.prepare('SELECT * FROM people WHERE login=?').get(login)
        let hash
        active++
        try { hash = await derive(password, person?.salt ?? '0'.repeat(32), 64) }
        finally { active-- }
        if (!person || !timingSafeEqual(hash, person.hash))
          return send(401, {error:'Nome ou senha incorretos.'})
        attempts.delete(login)
        const token = randomBytes(32).toString('hex')
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
        const result = db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM people WHERE id=? AND salt=?')
          .run(digest(token), now+12*3600000, person.id, person.salt)
        if (!result.changes) return bad()
        return send(200, {token, ...profile(person)})
      }
      const key = digest(req.headers.authorization?.replace(/^Bearer /,'') || '')
      const user = db.prepare('SELECT p.* FROM people p JOIN sessions s ON s.person=p.id WHERE digest=? AND expires>?').get(key, now)
      if (!user) return send(401, {error:'Entre novamente para continuar.'})
      if (route === 'POST /api/logout') {
        db.prepare('DELETE FROM sessions WHERE digest=?').run(key)
        return send(200, {})
      }
      if (route === 'GET /api/me') return send(200, profile(user))
      if (route === 'PUT /api/wishes') {
        if (typeof body?.wishes !== 'string' || body.wishes.length > 1000) return bad()
        const wishes = body.wishes.trim()
        db.prepare('UPDATE people SET wishes=? WHERE id=?').run(wishes, user.id)
        return send(200, {...profile(user), wishes})
      }
      if (route === 'GET /api/friend') {
        if (!user.friend) return send(409, {error:'O sorteio ainda não foi liberado.'})
        return send(200, db.prepare('SELECT name, wishes FROM people WHERE id=?').get(user.friend))
      }
      return send(404, {error:'Página não encontrada.'})
    } catch (error) {
      console.error(error.message)
      send(500, {error:'Erro no servidor. Tente novamente.'})
    }
  }
}

if (import.meta.main) {
  if (!process.env.SITE_ORIGIN) throw Error('Defina SITE_ORIGIN conforme o README.')
  createServer(handlerFor(openDB(), new URL(process.env.SITE_ORIGIN).origin)).listen(Number(process.env.PORT || 3000))
}
