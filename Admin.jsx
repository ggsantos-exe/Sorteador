import React, {useState, useRef, useEffect} from 'react'
import {ArrowLeft, Check, Copy, Gift, KeyRound, LockKeyhole, LogOut, Plus, ShieldCheck, Sparkles, Trash2, UsersRound, X} from 'lucide-react'

export default function Admin({base, close}) {
  const [token,setToken] = useState('')
  const [people,setPeople] = useState([])
  const [modal,setModal] = useState(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [copied,setCopied] = useState(false)
  const dialog = useRef(null)
  const drawn = people.some(p=>p.sorteado)
  const responsible = people.filter(p=>!p.responsavel)
  const children = people.filter(p=>p.responsavel)
  useEffect(()=>{
    if (modal) dialog.current.showModal()
    else dialog.current?.close()
  },[modal])

  function open(next) {
    setCopied(false)
    setError('')
    setModal(next)
  }

  async function run(action, data={}, key=token) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(base+'/api/admin',{
        method:'POST',redirect:'error',
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({action,...data})
      })
      const result = await response.json()
      if (!response.ok) {
        if (response.status===403) { setToken(''); setPeople([]); setModal(null) }
        setError(result.error)
        return
      }
      if (action==='entrar') {
        setToken(result.token)
        setPeople(result.people)
      } else if (action==='listar') setPeople(result)
      else if (action!=='sair') {
        open(result.senha ? {type:'pin',...result} : null)
        await run('listar')
      }
    } catch { setError('Falha na conexão. Atualize a lista antes de tentar novamente.') }
    finally {
      if (action==='sair') close()
      setBusy(false)
    }
  }

  const alert = error && <p role="alert" className="error">{error}</p>
  if (!token) return <main className="auth">
    <ShieldCheck size={40} color="var(--pine)"/>
    <h2>Área do organizador</h2>
    <p>Use a chave de administração para gerenciar a família e realizar o sorteio.</p>
    <form onSubmit={e=>{
      e.preventDefault()
      const key = e.currentTarget.elements.secret.value.trim()
      e.currentTarget.reset()
      run('entrar',{},key)
    }}>
      <label htmlFor="secret">Chave administrativa</label>
      <div className="field"><LockKeyhole/><input id="secret" required type="password" autoComplete="off" placeholder="Cole sua chave"/></div>
      <button disabled={busy} className="primary">Acessar painel</button>
    </form>
    {alert}
    <button className="back" disabled={busy} onClick={close}><ArrowLeft/> Voltar ao login</button>
  </main>

  const rule = 'Quem usa o perfil de um responsável não pode tirar esse responsável. O contrário é permitido.'
  const actions = {
    senha:['Gerar nova senha?', 'A senha anterior vai parar de funcionar e a pessoa precisará entrar novamente. Os desejos e o sorteio serão mantidos.', 'Gerar senha'],
    remover:['Remover participante?', 'O perfil e a lista de desejos serão apagados. Essa ação não pode ser desfeita.', 'Remover'],
    sortear:['Confirmar o sorteio?', 'Confira os nomes abaixo. Depois de sortear, não será possível mudar a lista ou sortear de novo.', 'Confirmar e sortear']
  }
  const confirm = actions[modal?.type]
  return <main className="admin">
    <header className="top">
      <div><div className="eyebrow"><Gift/> Amigo secreto</div><h2>Organização</h2></div>
      <button disabled={busy} onClick={()=>run('sair')}>Sair <LogOut/></button>
    </header>
    <div className="columns">
      <section className="list">
        <header><h3><UsersRound/> Participantes ({people.length})</h3>
          {!drawn && <button disabled={busy} className="add" onClick={()=>open({type:'add'})}><Plus/> Adicionar</button>}
        </header>
        {!people.length && <p>Cadastre primeiro os responsáveis e depois os perfis que eles vão gerenciar.</p>}
        {people.map(p=>{
          const managed = children.filter(child=>child.responsavel===p.nome)
          return <div className="person" key={p.id}>
            <span className="initial" aria-hidden="true">{p.nome[0].toUpperCase()}</span>
            <div><strong>{p.nome}</strong>
              {p.responsavel ? <small>Acesso de {p.responsavel}</small> : managed.length>0 && <small>Gerencia {managed.map(c=>c.nome).join(' e ')}</small>}
            </div>
            {!p.responsavel && <button disabled={busy} aria-label={'Nova senha de '+p.nome} onClick={()=>open({type:'senha',name:p.nome})}><KeyRound/> Nova senha</button>}
            {!drawn && !managed.length && <button className="remove" aria-label={'Remover '+p.nome} disabled={busy} onClick={()=>open({type:'remover',name:p.nome})}><Trash2/></button>}
          </div>
        })}
        <button className="back" disabled={busy} onClick={()=>run('listar')}>Atualizar lista</button>
      </section>
      <aside>
        <div className="result">
          <h3>{drawn?<Check/>:<Sparkles/>} {drawn?'Sorteio realizado':'Sorteio pendente'}</h3>
          <p>{drawn?'Cada participante já pode revelar o resultado em seu perfil.':'Confira os nomes antes de sortear. Você precisa de pelo menos três participantes.'}</p>
          {!drawn && <button className="primary" disabled={busy || people.length<3} onClick={()=>open({type:'sortear'})}><Gift/> Realizar sorteio</button>}
        </div>
        <div className="rules"><h3>Regras</h3>
          <p>Ninguém tira a si mesmo. Cada pessoa dá e recebe um presente, sem duplas recíprocas.</p>
          {!!children.length && <p>{rule}</p>}
          {children.map(c=><p key={c.id}><strong>{c.nome}</strong> não tira {c.responsavel}.</p>)}
        </div>
      </aside>
    </div>
    {!modal && alert}
    <dialog ref={dialog} aria-labelledby="modal-title" onCancel={e=>{e.preventDefault(); if(!busy) open(null)}}>
      <button className="dismiss" disabled={busy} aria-label="Fechar" onClick={()=>open(null)}><X/></button>
      {modal?.type==='add' && <>
        <h3 id="modal-title">Novo participante</h3>
        <form onSubmit={e=>{
          e.preventDefault()
          const {nome,guardian} = e.currentTarget.elements
          run('adicionar',{name:nome.value,guardian:Number(guardian.value)||null})
        }}>
          <label htmlFor="nome">Nome</label>
          <div className="field"><input required id="nome" placeholder="Nome do participante" maxLength={60}/></div>
          <label htmlFor="guardian">Como vai entrar?</label>
          <select id="guardian">
            <option value="">Com senha própria</option>
            {responsible.map(p=><option key={p.id} value={p.id}>Pelo acesso de {p.nome}</option>)}
          </select>
          <p>Perfis vinculados têm lista e sorteio próprios. Só o responsável pode acessá-los.</p>
          <button disabled={busy} className="primary">Cadastrar</button>
        </form>
      </>}
      {modal?.type==='pin' && <>
        <h3 id="modal-title">Senha de {modal.nome}</h3>
        <p>Esta senha só aparece agora. Compartilhe em particular.</p>
        <output>{modal.senha}</output>
        <button className="primary" onClick={async()=>{
          try {
            await navigator.clipboard.writeText('Amigo secreto: '+location.origin+'\nNome: '+modal.nome+'\nSenha: '+modal.senha)
            setCopied(true)
          } catch {setError('Copie a senha manualmente.')}
        }}>{copied?<Check/>:<Copy/>} {copied?'Acesso copiado':'Copiar acesso'}</button>
      </>}
      {confirm && <>
        <h3 id="modal-title">{confirm[0]}</h3>
        {modal.name && <h2>{modal.name}</h2>}
        <p>{confirm[1]}</p>
        {modal.type==='sortear' && <p><strong>{people.map(p=>p.nome).join(', ')}</strong></p>}
        <button className="primary" disabled={busy} onClick={()=>run(modal.type,modal.name?{name:modal.name}:{people})}>{confirm[2]}</button>
        <button className="back" disabled={busy} onClick={()=>open(null)}>Cancelar</button>
      </>}
      {modal && alert}
    </dialog>
  </main>
}
