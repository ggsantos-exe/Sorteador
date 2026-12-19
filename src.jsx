import React, {useState, useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {UserRound, LockKeyhole, Eye, EyeOff, ArrowRight, Gift, LogOut, Heart, Check, Sparkles} from 'lucide-react'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/fraunces/latin-600.css'
import '@fontsource/fraunces/latin-600-italic.css'
import './style.css'
import present from './presente.svg'

const base = import.meta.env.PROD ? (import.meta.env.VITE_API_URL || '') : ''
const pages = import.meta.env.VITE_PAGES === 'true'
const appUrl = import.meta.env.VITE_APP_URL

function App() {
  const [user, setUser] = useState(null)
  const [friend, setFriend] = useState(null)
  const [text, setText] = useState('')
  const [visible, show] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(!!sessionStorage.token)
  const [saved, setSaved] = useState(false)

  function clear() {
    sessionStorage.removeItem('token')
    setUser(null)
    setFriend(null)
    setText('')
    setSaved(false)
    show(false)
  }

  async function request(path, method = 'GET', data) {
    setBusy(true)
    setError('')
    try {
      const headers = {}
      if (sessionStorage.token) headers.Authorization = 'Bearer ' + sessionStorage.token
      if (data) headers['Content-Type'] = 'application/json'
      const res = await fetch(base + '/api/' + path, {method, headers, body:JSON.stringify(data)})
      const result = await res.json()
      if (!res.ok) {
        if (res.status === 401) clear()
        setError(result.error)
      } else return result
    } catch {
      setError('Não foi possível conectar. Verifique sua conexão e tente de novo.')
    } finally { setBusy(false) }
  }

  async function enter(credentials) {
    const result = await (credentials ? request('login','POST', credentials) : request('me'))
    if (result) {
      const {token, ...person} = result
      if (token) sessionStorage.token = token
      setUser(person)
      setText(person.wishes)
      show(false)
    }
  }
  useEffect(() => { if (!pages && sessionStorage.token) enter() }, [])

  async function save(event) {
    event.preventDefault()
    const result = await request('wishes','PUT',{wishes:text})
    if (result) {
      setUser(result)
      setText(result.wishes)
      setSaved(true)
    }
  }

  async function reveal() {
    setError('')
    if (friend) return setFriend(null)
    const result = await request('friend')
    if (result) {
      setFriend(result)
      setUser({...user,ready:true})
    }
  }

  return <main>
    <section className="cover">
      <div className="brand">
        <div className="edition">Em família</div>
        <h1>Amigo <em>Secreto</em></h1>
      </div>
      <img src={present} alt="" />
    </section>
    <section className="panel">
      {pages ? <>
        <Gift className="mail" size={42}/>
        <h2>{appUrl ? 'Boas-vindas!' : 'Em breve!'}</h2>
        {appUrl ? <>
          <p>Entre para montar sua lista de desejos e descobrir quem você tirou.</p>
          <a className="primary" href={appUrl}>Participar <ArrowRight size={20}/></a>
        </> : <p>Estamos preparando o amigo secreto da família. Quando estiver tudo pronto, você poderá entrar por aqui com o nome e a senha que receber.</p>}
      </> : !user ? <>
        <svg className="mail" width="46" height="40" viewBox="0 0 46 40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"><rect x="2" y="6" width="42" height="30" rx="5"/><path d="M3 9L23 25L43 9M4 34L18 21M42 34L28 21"/><path d="M23 27C2 15 18 9 23 15C28 9 44 15 23 27Z" fill="currentColor" stroke="#fffefa" strokeWidth="1.5"/></svg>
        <h2>Boas-vindas!</h2>
        <p>Entre para participar do amigo secreto.</p>
        <form onSubmit={e => {
          e.preventDefault()
          enter(Object.fromEntries(new FormData(e.currentTarget)))
        }}>
          <label htmlFor="name">Seu nome</label>
          <div className="field">
            <UserRound/>
            <input required id="name" name="name" autoComplete="username" maxLength={60} placeholder="Digite seu nome"/>
          </div>
          <label htmlFor="password">Senha</label>
          <div className="field">
            <LockKeyhole/>
            <input required id="password" name="password" autoComplete="current-password" maxLength={128} type={visible?'text':'password'} placeholder="Digite sua senha"/>
            <button type="button" className="eye" aria-label={visible?'Ocultar senha':'Mostrar senha'} onClick={()=>show(!visible)}>
              {visible ? <EyeOff/> : <Eye/>}
            </button>
          </div>
          <button className="primary" disabled={busy}>{busy?'Entrando…':'Entrar'} <ArrowRight/></button>
        </form>
        <details>
          <summary>Precisa de ajuda para entrar?</summary>
          <p>Peça seu nome de acesso e sua senha a quem organizou o sorteio.</p>
        </details>
      </> : <>
        <header><h2>Oi, {user.name}!</h2>
          <button disabled={busy} onClick={async()=>{await request('logout','POST'); clear()}}>Sair <LogOut/></button>
        </header>
        <section className="result">
          {friend ? <div aria-live="polite">
            <small>Você tirou</small><h2>{friend.name}</h2>
            <p>{friend.wishes || 'Ainda não há sugestões de presente. Confira de novo mais tarde.'}</p>
          </div> : <>
            <h3><Gift/> Meu amigo secreto</h3>
            <p>{user.ready?'O sorteio está pronto. Abra em segredo!':'Aguardando a liberação do sorteio.'}</p>
          </>}
          <button disabled={busy} onClick={reveal} className="primary">{friend?<EyeOff/>:<Sparkles/>}{friend?'Ocultar resultado':user.ready?'Revelar amigo secreto':'Verificar sorteio'}</button>
        </section>
        <form onSubmit={save}>
          <label htmlFor="wishes"><Heart/> Minha lista de desejos</label>
          <p>Quem tirou você poderá ver as sugestões.</p>
          <textarea id="wishes" rows="4" maxLength={1000} disabled={busy} placeholder="O que você gostaria de ganhar?" value={text} onChange={e=>{setText(e.target.value); setSaved(false)}}/>
          <button disabled={busy || text===user.wishes} className="save">{saved && <Check/>}{saved?'Lista salva!':'Salvar lista'}</button>
        </form>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  </main>
}

createRoot(document.getElementById('root')).render(<App/>)


