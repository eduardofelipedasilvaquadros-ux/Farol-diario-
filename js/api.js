// Chamadas ao Supabase sem biblioteca: Auth (e-mail e senha), PostgREST (tabelas e RPC),
// Storage (foto do dia) e a Edge Function de leitura. Tudo pelo fetch.
(function () {
  'use strict';
  const C = window.FAROL_CONFIG;
  const CHAVE_SESSAO = 'farol-sessao';

  const sessao = {
    ler() { try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)) || null; } catch (e) { return null; } },
    salvar(s) { localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); },
    sair() { localStorage.removeItem(CHAVE_SESSAO); },
  };

  const MSG = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme o e-mail pelo convite antes de entrar.',
    'JWT expired': 'Sua sessão expirou. Entre de novo.',
  };
  function traduzir(msg) {
    if (MSG[msg]) return MSG[msg];
    if (/duplicate key/i.test(msg)) return 'Já existe um registro igual.';
    return msg;
  }

  async function bruto(caminho, { metodo = 'GET', corpo, cabecalhos = {}, token } = {}) {
    const h = { apikey: C.supabaseKey, ...cabecalhos };
    if (token) h.Authorization = 'Bearer ' + token;
    let body;
    if (corpo !== undefined) {
      if (corpo instanceof Blob || corpo instanceof ArrayBuffer) body = corpo;
      else { body = JSON.stringify(corpo); h['Content-Type'] = h['Content-Type'] || 'application/json'; }
    }
    const r = await fetch(C.supabaseUrl + caminho, { method: metodo, headers: h, body });
    const texto = await r.text();
    let dados = null;
    try { dados = texto ? JSON.parse(texto) : null; } catch (e) { dados = texto; }
    if (!r.ok) {
      const msg = (dados && (dados.msg || dados.message || dados.error_description || dados.error)) || 'Erro ' + r.status;
      const erro = new Error(traduzir(String(msg)));
      erro.status = r.status;
      throw erro;
    }
    return dados;
  }

  // renova o token quando faltar pouco para expirar
  let renovando = null;
  async function tokenValido() {
    const s = sessao.ler();
    if (!s) return null;
    if (s.expira_em && s.expira_em * 1000 - Date.now() > 60000) return s.access_token;
    if (!renovando) {
      renovando = bruto('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: s.refresh_token } })
        .then((n) => { guardar(n); return n.access_token; })
        .catch(() => { sessao.sair(); return null; })
        .finally(() => { renovando = null; });
    }
    return renovando;
  }

  function guardar(n) {
    sessao.salvar({
      access_token: n.access_token,
      refresh_token: n.refresh_token,
      expira_em: n.expires_at || Math.floor(Date.now() / 1000) + (n.expires_in || 3600),
      user_id: (n.user && n.user.id) || sessao.ler()?.user_id,
      email: (n.user && n.user.email) || sessao.ler()?.email,
    });
  }

  async function chamar(caminho, opcoes = {}) {
    const token = await tokenValido();
    return bruto(caminho, { ...opcoes, token: token || C.supabaseKey });
  }

  const api = {
    traduzir,
    sessao,
    async entrar(email, senha) {
      const n = await bruto('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email, password: senha } });
      guardar(n);
      return n;
    },
    sair() { sessao.sair(); },
    // consultas PostgREST: caminho já com filtros, ex: '/rest/v1/contatos?select=*'
    ler: (caminho) => chamar(caminho),
    rpc: (nome, args) => chamar('/rest/v1/rpc/' + nome, { metodo: 'POST', corpo: args || {} }),
    inserir: (tabela, linha) => chamar('/rest/v1/' + tabela, { metodo: 'POST', corpo: linha, cabecalhos: { Prefer: 'return=representation' } }),
    atualizar: (tabela, filtro, linha) => chamar('/rest/v1/' + tabela + '?' + filtro, { metodo: 'PATCH', corpo: linha, cabecalhos: { Prefer: 'return=representation' } }),
    apagar: (tabela, filtro) => chamar('/rest/v1/' + tabela + '?' + filtro, { metodo: 'DELETE' }),
    async enviarFoto(caminho, arquivo) {
      const token = await tokenValido();
      await bruto('/storage/v1/object/' + C.bucket + '/' + caminho, {
        metodo: 'POST', corpo: arquivo, token,
        cabecalhos: { 'Content-Type': arquivo.type, 'x-upsert': 'true' },
      });
    },
    async linkFoto(caminho) {
      const r = await chamar('/storage/v1/object/sign/' + C.bucket + '/' + caminho, { metodo: 'POST', corpo: { expiresIn: 3600 } });
      return C.supabaseUrl + '/storage/v1' + r.signedURL;
    },
    async lerImagem(base64, tipo) {
      if (!C.funcaoLeitura) throw new Error('A leitura automática está desligada neste app.');
      return chamar('/functions/v1/' + C.funcaoLeitura, { metodo: 'POST', corpo: { imagem_base64: base64, tipo } });
    },
    async usuarioAtual() {
      const token = await tokenValido();
      if (!token) return null;
      return bruto('/auth/v1/user', { token });
    },
  };

  window.FarolApi = api;
})();
