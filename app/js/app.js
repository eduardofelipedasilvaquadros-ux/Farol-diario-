// Telas e fluxo do Farol diário. Usa FarolApi (api.js), FarolLegenda (legenda.js),
// FAROL_MODELOS (modelos.js) e FAROL_CONFIG (config.js).
(function () {
  'use strict';
  const A = window.FarolApi;
  const L = window.FarolLegenda;
  const M = window.FAROL_MODELOS;
  const MARCA = window.FAROL_MARCA;
  const FUSO = window.FAROL_CONFIG.fusoHorario;

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const estado = { perfil: null, contatos: [], dia: null, dataDia: '', fotoArquivo: null, editandoId: null };

  // ───── utilidades ─────
  const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: FUSO });
  function saudacao() {
    const h = parseInt(new Date().toLocaleString('pt-BR', { hour: 'numeric', hour12: false, timeZone: FUSO }), 10);
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  }
  function renderizar(modelo, nome, texto) {
    return String(modelo)
      .replaceAll('{saudacao}', saudacao())
      .replaceAll('{nome}', nome)
      .replaceAll('{primeiro_nome}', nome.split(' ')[0])
      .replaceAll('{texto}', texto || '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  function avisar(texto) {
    const a = $('aviso');
    a.textContent = texto;
    a.hidden = false;
    clearTimeout(avisar._t);
    avisar._t = setTimeout(() => { a.hidden = true; }, 2600);
  }
  const soDigitos = (t) => String(t || '').replace(/\D/g, '');
  const ehDono = () => estado.perfil && estado.perfil.papel === 'dono';

  // ───── tema e marca ─────
  function aplicarMarca() {
    $('marcaNome').textContent = MARCA.nome;
    document.title = MARCA.nome;
    document.documentElement.style.setProperty('--acento', MARCA.cor);
    document.querySelector('meta[name="theme-color"]').setAttribute('content', MARCA.cor);
  }
  function aplicarTema(t) {
    if (t) document.documentElement.dataset.tema = t;
    else delete document.documentElement.dataset.tema;
  }
  function alternarTema() {
    const atual = document.documentElement.dataset.tema;
    const escuroAgora = atual === 'escuro' || (!atual && matchMedia('(prefers-color-scheme: dark)').matches);
    const novo = escuroAgora ? 'claro' : 'escuro';
    localStorage.setItem('farol-tema', novo);
    aplicarTema(novo);
  }

  // ───── telas ─────
  const TELAS = ['dia', 'envio', 'contatos', 'historico'];
  function mostrar(tela) {
    const papelOk = ehDono() ? TELAS : ['envio', 'historico'];
    if (!papelOk.includes(tela)) tela = 'envio';
    for (const t of TELAS) $('tela-' + t).hidden = t !== tela;
    for (const a of document.querySelectorAll('#abas a')) {
      a.hidden = !papelOk.includes(a.dataset.aba);
      if (a.dataset.aba === tela) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    $('tela-login').hidden = true;
    $('tela-erro').hidden = true;
    $('abas').hidden = false;
    $('btnSair').hidden = false;
    if (tela === 'dia') carregarDia($('diaData').value || hojeSP());
    if (tela === 'envio') renderEnvio();
    if (tela === 'contatos') renderContatos();
    if (tela === 'historico') renderHistorico();
  }
  function rota() {
    const t = (location.hash || '#envio').slice(1);
    if (!A.sessao.ler()) return mostrarLogin();
    mostrar(t);
  }
  function mostrarLogin() {
    for (const t of TELAS) $('tela-' + t).hidden = true;
    $('abas').hidden = true;
    $('btnSair').hidden = true;
    $('tela-erro').hidden = true;
    $('tela-login').hidden = false;
  }
  function mostrarErro(e) {
    for (const t of TELAS) $('tela-' + t).hidden = true;
    $('tela-login').hidden = true;
    $('tela-erro').hidden = false;
    $('erroTexto').textContent = (e && e.message) || 'Erro desconhecido.';
  }

  // ───── carga inicial ─────
  async function iniciar() {
    try {
      if (!A.sessao.ler()) return mostrarLogin();
      const u = await A.usuarioAtual();
      if (!u) return mostrarLogin();
      const perfis = await A.ler('/rest/v1/perfis?select=papel,nome&user_id=eq.' + u.id);
      if (!perfis.length) {
        A.sair();
        $('loginErro').textContent = 'Esta conta ainda não tem perfil no Farol. Peça ao dono para liberar.';
        return mostrarLogin();
      }
      estado.perfil = perfis[0];
      await carregarContatos();
      if (!$('diaData').value) $('diaData').value = hojeSP();
      rota();
    } catch (e) {
      mostrarErro(e);
    }
  }

  async function carregarContatos() {
    estado.contatos = await A.ler('/rest/v1/contatos?select=*&order=papel,nome_farol');
  }

  // ───── login ─────
  $('formLogin').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('loginErro').textContent = '';
    try {
      await A.entrar($('loginEmail').value.trim(), $('loginSenha').value);
      $('loginSenha').value = '';
      await iniciar();
      if (!location.hash) location.hash = ehDono() ? '#dia' : '#envio';
    } catch (e) {
      $('loginErro').textContent = e.message;
    }
  });
  $('btnSair').addEventListener('click', () => {
    A.sair();
    estado.perfil = null;
    location.hash = '';
    mostrarLogin();
  });
  $('btnTentarDeNovo').addEventListener('click', iniciar);
  $('btnTema').addEventListener('click', alternarTema);

  // "Esqueci a senha": manda o link por e-mail; o link volta para este site com a tela de definir senha
  $('btnEsqueci').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { $('loginAviso').textContent = 'Digite seu e-mail no campo acima primeiro.'; return; }
    try {
      await A.recuperarSenha(email);
      $('loginAviso').textContent = 'Se o e-mail estiver cadastrado, o link para definir a senha chegou na caixa de entrada (confira o spam).';
    } catch (e) {
      $('loginAviso').textContent = 'Não consegui enviar: ' + e.message;
    }
  });

  // volta do e-mail de convite ou recuperação: pede a nova senha antes de entrar
  $('formSenha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const a = $('senhaNova').value;
    if (a !== $('senhaRepete').value) { $('senhaErro').textContent = 'As senhas não são iguais.'; return; }
    try {
      await A.definirSenha(a);
      $('senhaNova').value = ''; $('senhaRepete').value = '';
      $('tela-senha').hidden = true;
      await iniciar();
      if (!location.hash) location.hash = ehDono() ? '#dia' : '#envio';
    } catch (e) {
      $('senhaErro').textContent = e.message;
    }
  });

  // ───── dia ─────
  async function carregarDia(data) {
    try {
      estado.dataDia = data;
      $('diaData').value = data;
      const linhas = await A.ler('/rest/v1/dias?select=*&data=eq.' + data);
      estado.dia = linhas[0] || {
        data, legenda: '', recado: '', tecnicos: {}, sem_foto: false, imagem_path: null,
        gestor_intro: 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario',
      };
      $('diaLegenda').value = estado.dia.legenda || '';
      $('diaRecado').value = estado.dia.recado || '';
      $('diaIntro').value = estado.dia.gestor_intro || '';
      $('diaSemFoto').checked = !!estado.dia.sem_foto;
      $('diaStatus').textContent = linhas[0] ? 'Dia carregado.' : 'Dia novo, ainda não salvo.';
      await mostrarPreviaFoto();
      renderTecnicos();
      const dono = ehDono();
      for (const el of document.querySelectorAll('#tela-dia button, #tela-dia input, #tela-dia textarea, #tela-dia select')) {
        if (el.id === 'diaData' || el.id === 'btnCarregarDia') continue;
        el.disabled = !dono;
      }
    } catch (e) {
      avisar('Não consegui abrir o dia: ' + e.message);
    }
  }

  async function mostrarPreviaFoto() {
    const box = $('diaFotoPrevia');
    box.innerHTML = '';
    if (!estado.dia || !estado.dia.imagem_path) { $('diaFotoStatus').textContent = 'Sem foto salva para este dia.'; return; }
    try {
      const url = await A.linkFoto(estado.dia.imagem_path);
      box.innerHTML = '<img class="foto-previa" alt="Foto do Farol do dia" src="' + esc(url) + '">';
      $('diaFotoStatus').textContent = 'Foto salva para este dia.';
    } catch (e) {
      $('diaFotoStatus').textContent = 'Foto salva, mas não consegui mostrar agora: ' + e.message;
    }
  }

  function renderTecnicos() {
    const box = $('listaTecnicos');
    box.innerHTML = '';
    const tecnicos = estado.contatos.filter((c) => c.papel === 'tecnico');
    if (!tecnicos.length) { box.innerHTML = '<p class="suave">Nenhum técnico cadastrado ainda.</p>'; return; }
    for (const c of tecnicos) {
      const wrap = document.createElement('label');
      wrap.innerHTML = esc(c.nome_farol) + ' <textarea rows="3" data-tecnico="' + esc(c.nome_farol) + '"></textarea>';
      wrap.querySelector('textarea').value = (estado.dia && estado.dia.tecnicos && estado.dia.tecnicos[c.nome_farol]) || '';
      box.appendChild(wrap);
    }
  }

  function lerIndicadores() {
    const n = (id) => { const v = $(id).value; return v === '' ? null : Number(v); };
    return {
      data: estado.dataDia,
      mes_programadas: n('indMesProg'), mes_realizadas: n('indMesReal'),
      d1_programadas: n('indD1Prog'), d1_realizadas: n('indD1Real'),
      hoje_total: n('indHojeTotal'), hoje_realizadas: n('indHojeReal'),
      notas_total: n('indNotas'), destaque: $('indDestaque').value,
    };
  }
  function preencherIndicadores(i) {
    const set = (id, v) => { if (v != null) $(id).value = v; };
    set('indMesProg', i.mes_programadas); set('indMesReal', i.mes_realizadas);
    set('indD1Prog', i.d1_programadas); set('indD1Real', i.d1_realizadas);
    set('indHojeTotal', i.hoje_total); set('indHojeReal', i.hoje_realizadas);
    set('indNotas', i.notas_total);
  }

  $('btnCarregarDia').addEventListener('click', () => carregarDia($('diaData').value || hojeSP()));
  $('btnGerarLegenda').addEventListener('click', () => {
    $('diaLegenda').value = L.montarLegenda(lerIndicadores());
    avisar('Legenda gerada. Confira antes de salvar.');
  });

  $('diaFoto').addEventListener('change', (ev) => {
    estado.fotoArquivo = ev.target.files[0] || null;
    $('diaFotoStatus').textContent = estado.fotoArquivo ? 'Foto escolhida: ' + estado.fotoArquivo.name + ' (será enviada ao salvar).' : '';
  });

  $('btnLerFoto').addEventListener('click', async () => {
    const arq = $('diaFoto').files[0];
    if (!arq) return avisar('Escolha a foto do Farol primeiro.');
    if (!window.FAROL_CONFIG.funcaoLeitura) return avisar('A leitura automática está desligada. Preencha os indicadores à mão.');
    $('diaFotoStatus').textContent = 'Lendo a foto… isso leva alguns segundos.';
    try {
      const base64 = await new Promise((ok, falha) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1]);
        r.onerror = () => falha(new Error('não consegui ler o arquivo'));
        r.readAsDataURL(arq);
      });
      const resp = await A.lerImagem(base64, arq.type);
      if (resp.data) { estado.dataDia = resp.data; $('diaData').value = resp.data; }
      preencherIndicadores(resp.indicadores || {});
      $('diaFotoStatus').textContent = 'Indicadores lidos. Confira os números antes de gerar a legenda.';
    } catch (e) {
      $('diaFotoStatus').textContent = 'Não consegui ler: ' + e.message;
    }
  });

  $('btnSalvarDia').addEventListener('click', async () => {
    if (!ehDono()) return;
    const btn = $('btnSalvarDia');
    btn.disabled = true;
    $('diaStatus').textContent = 'Salvando…';
    try {
      const data = estado.dataDia || $('diaData').value;
      let caminho = estado.dia && estado.dia.imagem_path;
      if (estado.fotoArquivo) {
        const ext = (estado.fotoArquivo.name.split('.').pop() || 'jpg').toLowerCase();
        caminho = data + '/farol.' + ext;
        await A.enviarFoto(caminho, estado.fotoArquivo);
        estado.fotoArquivo = null;
        $('diaFoto').value = '';
      }
      const tecnicos = {};
      for (const t of document.querySelectorAll('#listaTecnicos textarea')) {
        const v = t.value.trim();
        if (v) tecnicos[t.dataset.tecnico] = v;
      }
      await A.rpc('salvar_dia', {
        p_data: data,
        p_legenda: $('diaLegenda').value,
        p_recado: $('diaRecado').value,
        p_tecnicos: tecnicos,
        p_sem_foto: $('diaSemFoto').checked,
        p_imagem_path: caminho || null,
        p_gestor_intro: $('diaIntro').value,
      });
      $('diaStatus').textContent = 'Dia salvo às ' + new Date().toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }) + '.';
      await carregarDia(data);
      avisar('Dia salvo.');
    } catch (e) {
      $('diaStatus').textContent = 'Não salvei: ' + e.message;
    } finally {
      btn.disabled = false;
    }
  });

  // ───── envio ─────
  function textoPara(c) {
    const dia = estado.dia || {};
    const legenda = String(dia.legenda || '').trim();
    if (c.papel === 'tecnico') {
      const t = String((dia.tecnicos || {})[c.nome_farol] || '').trim();
      return t ? renderizar(M.tecnico, c.nome_farol, t) : null;
    }
    if (!legenda) return null;
    if (c.papel === 'gestor') {
      const intro = String(dia.gestor_intro || '').trim();
      return renderizar(M.gestor, c.nome_farol, intro ? intro + '\n\n' + legenda : legenda);
    }
    return renderizar(M.grupo, c.nome_farol, legenda);
  }

  async function renderEnvio() {
    const box = $('listaEnvio');
    const data = $('diaData').value || hojeSP();
    $('envioStatus').textContent = 'Carregando o dia ' + L.dataBR(data) + '…';
    try {
      if (!estado.dia || estado.dataDia !== data) {
        const linhas = await A.ler('/rest/v1/dias?select=*&data=eq.' + data);
        estado.dia = linhas[0] || { legenda: '', tecnicos: {}, gestor_intro: '', sem_foto: false, imagem_path: null };
        estado.dataDia = data;
      }
      const enviados = await A.ler('/rest/v1/envios?select=contato_id&data=eq.' + data + '&modo=eq.envio&status=eq.enviado');
      const marcados = new Set(enviados.map((e) => e.contato_id));
      box.innerHTML = '';
      // mesma ordem do Farol antigo: técnicos primeiro, grupo depois, gestor por último
      const ordem = { tecnico: 0, grupo: 1, gestor: 2 };
      const ativos = estado.contatos.filter((c) => c.enviar).sort((a, b) => ordem[a.papel] - ordem[b.papel]);
      if (!ativos.length) box.innerHTML = '<p class="suave">Nenhum contato marcado para receber o Farol.</p>';
      $('envioStatus').textContent = ativos.length + ' contato(s) para o dia ' + L.dataBR(data) + '. ' + marcados.size + ' marcado(s) como enviado(s).';
      for (const c of ativos) box.appendChild(cardEnvio(c, marcados.has(c.id)));
    } catch (e) {
      $('envioStatus').textContent = 'Não consegui carregar: ' + e.message;
    }
  }

  function cardEnvio(c, feito) {
    const texto = textoPara(c);
    const div = document.createElement('div');
    div.className = 'item';
    const rotulo = { tecnico: 'Técnico', grupo: 'Grupo', gestor: 'Gestor' }[c.papel];
    const selo = feito ? '<span class="selo ok">Enviado</span>' : '<span class="selo">Pendente</span>';
    const corpo = texto
      ? '<div class="previa">' + esc(texto) + '</div>'
      : '<p class="suave">Sem mensagem para este contato neste dia.</p>';
    let acoes = '';
    if (c.eu && c.telefone) {
      // teste: manda uma mensagem de teste para o próprio número (não vai para ninguém mais)
      const lista = (window.FAROL_MODELOS.testes || []);
      const modeloTeste = lista.length ? lista[Math.floor(Math.random() * lista.length)] : window.FAROL_MODELOS.teste;
      const textoTeste = renderizar(modeloTeste, c.nome_farol, '');
      acoes += '<a class="ghost" target="_blank" rel="noopener" style="padding:9px 16px;border-radius:999px;border:1px solid var(--borda);color:var(--texto);text-decoration:none" href="https://wa.me/' + (c.telefone.startsWith('55') ? c.telefone : '55' + c.telefone) + '?text=' + encodeURIComponent(textoTeste) + '">Enviar teste para mim</a>';
    }
    if (texto) {
      if (c.papel !== 'grupo' && c.telefone) acoes += '<a class="primario" style="padding:9px 16px;border-radius:999px;color:#fff;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/' + (c.telefone.startsWith('55') && c.telefone.length >= 12 ? c.telefone : '55' + c.telefone) + '?text=' + encodeURIComponent(texto) + '">Abrir no WhatsApp</a>';
      acoes += '<button class="ghost" type="button" data-copiar>Copiar texto</button>';
      if (c.papel === 'grupo') acoes += '<span class="suave">Grupo: copie o texto e cole no grupo.</span>';
      acoes += '<button class="ghost" type="button" data-marcar="' + c.id + '" data-feito="' + (feito ? '1' : '0') + '">' + (feito ? 'Desmarcar' : 'Marcar enviado') + '</button>';
    }
    div.innerHTML =
      '<div class="cabeca"><strong>' + esc(c.nome_farol) + '</strong><span class="suave">' + rotulo + '</span>' + selo + '</div>' +
      corpo + '<div class="linha">' + acoes + '</div>';
    const btnCopiar = div.querySelector('[data-copiar]');
    if (btnCopiar) btnCopiar.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); avisar('Texto copiado.'); } catch (e) { avisar('Não consegui copiar. Selecione o texto manualmente.'); }
    });
    const btnMarcar = div.querySelector('[data-marcar]');
    if (btnMarcar) btnMarcar.addEventListener('click', async () => {
      const data = estado.dataDia;
      btnMarcar.disabled = true;
      try {
        await A.rpc('registrar_envio', { p_contato: c.id, p_data: data, p_modo: 'envio', p_status: feito ? 'pulado' : 'enviado', p_detalhe: feito ? 'desmarcado' : 'marcado no app' });
        avisar(feito ? 'Marcação removida.' : 'Marcado como enviado.');
        renderEnvio();
      } catch (e) {
        avisar('Não consegui registrar: ' + e.message);
        btnMarcar.disabled = false;
      }
    });
    return div;
  }

  $('btnBaixarFoto').addEventListener('click', async () => {
    try {
      if (!estado.dia || !estado.dia.imagem_path) return avisar('Este dia não tem foto salva.');
      const url = await A.linkFoto(estado.dia.imagem_path);
      const a = document.createElement('a');
      a.href = url; a.download = 'farol-' + estado.dataDia + '.' + estado.dia.imagem_path.split('.').pop();
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { avisar('Não consegui baixar: ' + e.message); }
  });

  // ───── contatos ─────
  function renderContatos() {
    const box = $('listaContatos');
    box.innerHTML = '';
    for (const c of estado.contatos) {
      const div = document.createElement('div');
      div.className = 'item';
      const rot = { tecnico: 'Técnico', grupo: 'Grupo', gestor: 'Gestor' }[c.papel];
      div.innerHTML =
        '<div class="cabeca"><strong>' + esc(c.nome_farol) + '</strong><span class="selo">' + rot + '</span>' +
        (c.enviar ? '' : '<span class="selo pulado">Fora do envio</span>') +
        (c.msg_propria ? '<span class="selo">Msg própria</span>' : '') + '</div>' +
        '<div class="suave">' + esc(c.telefone || c.nome_whatsapp || 'sem telefone') + '</div>' +
        '<div class="linha"><button class="ghost" type="button" data-editar>Editar</button><button class="ghost perigo" type="button" data-apagar>Apagar</button></div>';
      div.querySelector('[data-editar]').addEventListener('click', () => preencherContato(c));
      div.querySelector('[data-apagar]').addEventListener('click', async () => {
        if (!confirm('Apagar o contato ' + c.nome_farol + '?')) return;
        try { await A.apagar('contatos', 'id=eq.' + c.id); await carregarContatos(); renderContatos(); avisar('Contato apagado.'); }
        catch (e) { avisar('Não consegui apagar: ' + e.message); }
      });
      box.appendChild(div);
    }
    if (!estado.contatos.length) box.innerHTML = '<p class="suave">Nenhum contato ainda.</p>';
    $('contatoErro').textContent = '';
  }

  function preencherContato(c) {
    estado.editandoId = c.id;
    $('cNome').value = c.nome_farol;
    $('cNomeWa').value = c.nome_whatsapp || '';
    $('cTel').value = c.telefone || '';
    $('cPapel').value = c.papel;
    $('cEnviar').checked = !!c.enviar;
    $('cMsgPropria').checked = !!c.msg_propria;
    $('cNome').focus();
  }
  function limparFormContato() {
    estado.editandoId = null;
    $('formContato').reset();
    $('cEnviar').checked = true;
    $('contatoErro').textContent = '';
  }
  $('btnCancelarContato').addEventListener('click', limparFormContato);

  $('formContato').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!ehDono()) return;
    const papel = $('cPapel').value;
    const tel = soDigitos($('cTel').value);
    if (papel !== 'grupo' && !/^[0-9]{10,13}$/.test(tel)) {
      $('contatoErro').textContent = 'Telefone inválido. Use DDD e número, só dígitos (ex.: 11912345678).';
      return;
    }
    const linha = {
      nome_farol: $('cNome').value.trim(),
      nome_whatsapp: $('cNomeWa').value.trim(),
      telefone: papel === 'grupo' ? '' : tel,
      papel,
      enviar: $('cEnviar').checked,
      msg_propria: $('cMsgPropria').checked,
    };
    try {
      if (estado.editandoId) await A.atualizar('contatos', 'id=eq.' + estado.editandoId, linha);
      else await A.inserir('contatos', linha);
      limparFormContato();
      await carregarContatos();
      renderContatos();
      avisar('Contato salvo.');
    } catch (e) {
      $('contatoErro').textContent = e.message;
    }
  });

  // ───── histórico ─────
  async function renderHistorico() {
    const box = $('listaHistorico');
    box.innerHTML = '<p class="suave">Carregando…</p>';
    try {
      const linhas = await A.ler('/rest/v1/envios?select=*&order=criado_em.desc&limit=300');
      box.innerHTML = '';
      if (!linhas.length) box.innerHTML = '<p class="suave">Nenhum envio registrado ainda.</p>';
      for (const e of linhas) {
        const div = document.createElement('div');
        div.className = 'item';
        const quando = new Date(e.criado_em).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
        div.innerHTML = '<div class="cabeca"><strong>' + esc(e.nome_contato) + '</strong><span class="selo ' + (e.status === 'enviado' ? 'ok' : 'pulado') + '">' + (e.status === 'enviado' ? 'Enviado' : 'Desmarcado') + '</span></div>' +
          '<div class="suave">' + L.dataBR(e.data) + ' · ' + quando + (e.modo === 'teste' ? ' · teste' : '') + '</div>';
        box.appendChild(div);
      }
    } catch (e) {
      box.innerHTML = '<p class="erro">' + esc(e.message) + '</p>';
    }
  }

  // ───── arranque ─────
  window.addEventListener('hashchange', rota);
  $('diaData').value = hojeSP();
  aplicarMarca();
  const temaSalvo = localStorage.getItem('farol-tema');
  if (temaSalvo) aplicarTema(temaSalvo);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (A.capturarRetornoDoEmail()) {
    // veio do e-mail (convite ou recuperação): só pede a senha nova; o resto carrega depois
    for (const t of TELAS) $('tela-' + t).hidden = true;
    $('tela-login').hidden = true;
    $('abas').hidden = true;
    $('btnSair').hidden = true;
    $('tela-senha').hidden = false;
  } else {
    iniciar();
  }
})();
