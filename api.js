import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { promisify } from 'node:util'
import { normalize, roster, register, remove, draw } from './sorteio.js'

const defaultDerive = promisify(scrypt)
const digest = token => createHash('sha256').update(token).digest('hex')
const profile = ({name, wishes, friend}) => ({name, wishes, ready: friend != null})

function admin(db, body, key, secret, send) {
  const master = secret && timingSafeEqual(Buffer.from(key), Buffer.from(digest(secret)))
  const now = Date.now()
  const {action, name='', guardian=null} = body || {}
  if (!master && !db.prepare('SELECT 1 FROM admin_sessions WHERE digest=? AND expires>?').get(key,now))
    return send(403,{error:'Chave inválida ou sessão administrativa expirada.'})
  try {
    switch (action) {
      case 'entrar': {
        if (!master) return send(403,{error:'Informe a chave administrativa.'})
        const token = randomBytes(32).toString('hex')
        db.prepare('DELETE FROM admin_sessions WHERE expires<=?').run(now)
        db.prepare('INSERT INTO admin_sessions VALUES(?,?)').run(digest(token),now+30*60000)
        return send(200,{token,people:roster(db)})
      }
      case 'sair':
        db.prepare('DELETE FROM admin_sessions WHERE digest=?').run(key)
        break
      case 'listar': return send(200,roster(db))
      case 'adicionar':
      case 'senha': {
        if (typeof name!=='string' || (guardian!==null && !Number.isSafeInteger(guardian)))
          return send(400,{error:'Confira o nome e o responsável.'})
        const senha = register(db,name,action==='senha',undefined,guardian)
        return send(200,{nome:name.trim(),senha})
      }
      case 'remover': remove(db,name); break
      case 'sortear':
        if (!master && !Array.isArray(body.people)) return send(400,{error:'Confirme a lista antes de sortear.'})
        draw(db,body.people)
        break
      default: return send(400,{error:'Comando inválido.'})
    }
    return send(200,{ok:true})
  } catch (error) { return send(400,{error:error.message}) }
}

export function handlerFor(db, origin, derive = defaultDerive, secret = process.env.ADMIN_KEY) {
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
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Profile')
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
      const key = digest(req.headers.authorization?.replace(/^Bearer /,'') || '')
      if (route === 'POST /api/admin') return admin(db,body,key,secret,send)
      const profiles = person => {
        const children = db.prepare('SELECT id,name FROM people JOIN managed ON child=id WHERE guardian=? ORDER BY name').all(person.id)
        return children.length ? {children} : {}
      }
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
        const person = db.prepare('SELECT * FROM people WHERE login=? AND id NOT IN (SELECT child FROM managed)').get(login)
        if (person) {
          const lock = db.prepare('SELECT * FROM failures WHERE person=?').get(person.id)
          if (lock && lock.until_ms > now && lock.attempts >= 6)
            return send(429,{error:'Muitas tentativas. Aguarde até 15 minutos ou peça uma nova senha.'})
          if (!lock || lock.until_ms <= now)
            db.prepare('INSERT OR REPLACE INTO failures VALUES(?,1,?)').run(person.id,now+900000)
          else db.prepare('UPDATE failures SET attempts=attempts+1 WHERE person=?').run(person.id)
        }
        let hash
        active++
        try { hash = await derive(password, person?.salt ?? '0'.repeat(32), 64) }
        finally { active-- }
        if (!person || !timingSafeEqual(hash, person.hash))
          return send(401, {error:'Nome ou senha incorretos.'})
        attempts.delete(login)
        db.prepare('DELETE FROM failures WHERE person=?').run(person.id)
        const token = randomBytes(32).toString('hex')
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
        const result = db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM people WHERE id=? AND salt=?')
          .run(digest(token), now+12*3600000, person.id, person.salt)
        if (!result.changes) return bad()
        return send(200, {token, ...profile(person), ...profiles(person)})
      }
      const owner = db.prepare('SELECT p.* FROM people p JOIN sessions s ON s.person=p.id WHERE digest=? AND expires>?').get(key, now)
      if (!owner) return send(401, {error:'Entre novamente para continuar.'})
      if (route === 'POST /api/logout') {
        db.prepare('DELETE FROM sessions WHERE digest=?').run(key)
        return send(200, {})
      }
      const selected = req.headers['x-profile']
      const user = selected === undefined ? owner : db.prepare(
        'SELECT p.* FROM people p JOIN managed ON p.id=child WHERE guardian=? AND child=?'
      ).get(owner.id,selected)
      if (!user) return send(403,{error:'Você não pode acessar este perfil.'})
      if (route === 'GET /api/me') return send(200, {...profile(user),...profiles(user)})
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
