// A chave administrativa fica apenas no terminal do organizador e no Worker.
const [action, ...parts] = process.argv.slice(2)
const {APP_URL, ADMIN_KEY} = process.env
if (!APP_URL || !ADMIN_KEY || !/^https:\/\/[a-z0-9.-]+$/.test(APP_URL)) {
  throw Error('Configure APP_URL e ADMIN_KEY em .env.online conforme o README.')
}
const response = await fetch(APP_URL+'/api/admin', {
  method:'POST', redirect:'error',
  headers:{Authorization:'Bearer '+ADMIN_KEY,'Content-Type':'application/json'},
  body: JSON.stringify({action,name:parts.join(' ')})
})
const result = await response.json()
if (!response.ok) {
  console.error(result.error)
  process.exitCode = 1
} else if (Array.isArray(result)) console.table(result)
else console.log(result)
