// Telas e fluxo do Farol diário. Usa FarolApi (api.js), FarolLegenda (legenda.js),
// FAROL_MODELOS (modelos.js) e FAROL_CONFIG (config.js).
(function () {
  'use strict';
  const A = window.FarolApi;
  const L = window.FarolLegenda;
  const M = window.FAROL_MODELOS;
  const MARCA = window.FAROL_MARCA;
  const FUSO = window.FAROL_CONFIG.fusoHorario;
  const MAX_FOTOS = 10;
  const LADO_MAX_FOTO = 1600;   // lado maior, em pixels, antes de subir (economiza espaço e custo da leitura)

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const estado = {
    perfil: null, contatos: [], dia: null, dataDia: '', editandoId: null,
    fotosNovas: [],     // { blob, url } já reduzidas, ainda não salvas
    fotosSalvas: [],    // caminhos no Storage já salvos neste dia
    fotosRemover: [],   // caminhos salvos que serão apagados ao salvar
  };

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
    avisar._t = setTimeout(() => { a.hidden = true; }, 3200);
  }
  const soDigitos = (t) => String(t || '').replace(/\D/g, '');
  const ehDono = () => estado.perfil && estado.perfil.papel === 'dono';
  const salvasAtuais = () => estado.fotosSalvas.filter((p) => !estado.fotosRemover.includes(p));
  const totalFotos = () => salvasAtuais().length + estado.fotosNovas.length;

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
    $('tela-senha').hidden = true;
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
    $('tela-senha').hidden = true;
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
  function limparEscolhidas() {
    for (const f of estado.fotosNovas) URL.revokeObjectURL(f.url);
    estado.fotosNovas = [];
  }

  async function carregarDia(data) {
    try {
      estado.dataDia = data;
      $('diaData').value = data;
      const linhas = await A.ler('/rest/v1/dias?select=*&data=eq.' + data);
      estado.dia = linhas[0] || {
        data, legenda: '', recado: '', tecnicos: {}, sem_foto: false, imagem_path: null, imagens: [],
        gestor_intro: 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario',
      };
      $('diaLegenda').value = estado.dia.legenda || '';
      $('diaRecado').value = estado.dia.recado || '';
      $('diaIntro').value = estado.dia.gestor_intro || '';
      $('diaSemFoto').checked = !!estado.dia.sem_foto;
      $('diaStatus').textContent = linhas[0] ? 'Dia carregado.' : 'Dia novo, ainda não salvo.';
      limparEscolhidas();
      estado.fotosRemover = [];
      const lista = Array.isArray(estado.dia.imagens) && estado.dia.imagens.length
        ? estado.dia.imagens
        : (estado.dia.imagem_path ? [estado.dia.imagem_path] : []);
      estado.fotosSalvas = lista.filter((p) => typeof p === 'string' && p);
      renderFotos();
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

  // ───── fotos: escolher, arrastar, miniaturas, remover ─────
  function reduzirImagem(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, LADO_MAX_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? ok(b) : falha(new Error('não consegui reduzir a imagem'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('arquivo de imagem inválido')); };
      img.src = url;
    });
  }
  function blobParaBase64(blob) {
    return new Promise((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1]);
      r.onerror = () => falha(new Error('não consegui ler a foto'));
      r.readAsDataURL(blob);
    });
  }

  async function adicionarFotos(lista) {
    const arquivos = Array.from(lista || []).filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
    if (!arquivos.length) return avisar('Escolha arquivos PNG, JPEG ou WEBP.');
    const vagas = MAX_FOTOS - totalFotos();
    if (vagas <= 0) return avisar('Já são 10 fotos neste dia. Remova alguma para adicionar outra.');
    const usar = arquivos.slice(0, vagas);
    if (usar.length < arquivos.length) avisar('Só cabem mais ' + vagas + ' foto(s). As outras ficaram de fora.');
    $('diaFotoStatus').textContent = 'Preparando ' + usar.length + ' foto(s)…';
    for (const f of usar) {
      try {
        const blob = await reduzirImagem(f);
        estado.fotosNovas.push({ blob, url: URL.createObjectURL(blob) });
      } catch (e) {
        avisar(f.name + ': ' + e.message);
      }
      renderFotos();
    }
    $('diaFotoStatus').textContent = '';
    renderFotos();
  }

  function renderFotos() {
    $('contadorFotos').textContent = totalFotos() + '/' + MAX_FOTOS;
    const escolhidas = $('fotosEscolhidas');
    escolhidas.innerHTML = '';
    estado.fotosNovas.forEach((f, i) => {
      const d = document.createElement('div');
      d.className = 'foto-mini';
      d.innerHTML = '<img alt="Foto escolhida ' + (i + 1) + '" src="' + f.url + '"><button type="button" aria-label="Remover foto">×</button>';
      d.querySelector('button').addEventListener('click', () => {
        URL.revokeObjectURL(f.url);
        estado.fotosNovas.splice(i, 1);
        renderFotos();
      });
      escolhidas.appendChild(d);
    });
    if (!estado.fotosNovas.length) escolhidas.innerHTML = '<p class="suave">Nenhuma foto escolhida ainda.</p>';
    renderFotosSalvas();
  }

  async function renderFotosSalvas() {
    const box = $('fotosSalvas');
    box.innerHTML = '';
    const atuais = salvasAtuais();
    if (!atuais.length) { box.innerHTML = '<p class="suave">Nenhuma foto salva neste dia.</p>'; return; }
    for (const caminho of atuais) {
      const d = document.createElement('div');
      d.className = 'foto-mini';
      d.innerHTML = '<img alt="Foto salva do Farol" src=""><button type="button" aria-label="Tirar esta foto do dia">×</button>';
      d.querySelector('button').addEventListener('click', () => {
        estado.fotosRemover.push(caminho);
        renderFotos();
      });
      box.appendChild(d);
      A.linkFoto(caminho).then((url) => { d.querySelector('img').src = url; }).catch(() => {
        d.querySelector('img').alt = 'Não consegui mostrar esta foto';
      });
    }
  }

  // escolher pelo seletor (vários arquivos) e arrastar e soltar
  const zona = $('dropFotos');
  zona.addEventListener('click', (ev) => { if (ev.target.id !== 'diaFoto') $('diaFoto').click(); });
  zona.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('diaFoto').click(); } });
  $('btnEscolherFotos').addEventListener('click', (ev) => { ev.stopPropagation(); $('diaFoto').click(); });
  $('diaFoto').addEventListener('change', async (ev) => {
    const lista = ev.target.files;
    await adicionarFotos(lista);
    ev.target.value = '';
  });
  ['dragenter', 'dragover'].forEach((tipo) => zona.addEventListener(tipo, (ev) => {
    ev.preventDefault(); zona.classList.add('arrastando');
  }));
  ['dragleave', 'drop'].forEach((tipo) => zona.addEventListener(tipo, (ev) => {
    ev.preventDefault(); zona.classList.remove('arrastando');
  }));
  zona.addEventListener('drop', (ev) => { adicionarFotos(ev.dataTransfer.files); });

  $('btnLimparFotos').addEventListener('click', () => { limparEscolhidas(); renderFotos(); });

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

  // lê todas as fotos escolhidas de uma vez (a função junta os números)
  $('btnLerFoto').addEventListener('click', async () => {
    if (!estado.fotosNovas.length) return avisar('Escolha as fotos primeiro.');
    if (!window.FAROL_CONFIG.funcaoLeitura) return avisar('A leitura automática está desligada. Preencha os indicadores à mão.');
    $('diaFotoStatus').textContent = 'Lendo ' + estado.fotosNovas.length + ' foto(s)… isso pode levar alguns segundos.';
    try {
      const imagens = [];
      for (const f of estado.fotosNovas) imagens.push({ base64: await blobParaBase64(f.blob), tipo: 'image/jpeg' });
      const resp = await A.lerImagens(imagens);
      // mesmo caminho da colagem manual: preenche indicadores, data e mensagens dos técnicos
      $('respostaClaude').value = JSON.stringify(resp.bruto || {});
      aplicarRespostaClaude();
      $('diaFotoStatus').textContent = 'Leitura de ' + imagens.length + ' foto(s) concluída. Confira os números e as mensagens antes de salvar.';
    } catch (e) {
      $('diaFotoStatus').textContent = 'Não consegui ler: ' + e.message;
      avisar('Não consegui ler as fotos: ' + e.message);
      $('btnLerFoto').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });

  $('btnSalvarDia').addEventListener('click', async () => {
    if (!ehDono()) return;
    const btn = $('btnSalvarDia');
    btn.disabled = true;
    $('diaStatus').textContent = 'Salvando…';
    try {
      const data = estado.dataDia || $('diaData').value;
      // sobe as fotos novas (já reduzidas) e monta a lista final
      const novos = [];
      for (let i = 0; i < estado.fotosNovas.length; i++) {
        const caminho = data + '/' + Date.now() + '-' + i + '.jpg';
        await A.enviarFoto(caminho, estado.fotosNovas[i].blob);
        novos.push(caminho);
      }
      const finais = [...salvasAtuais(), ...novos].slice(0, MAX_FOTOS);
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
        p_imagem_path: finais[0] || null,
        p_gestor_intro: $('diaIntro').value,
        p_imagens: finais,
      });
      // só apaga do Storage as fotos tiradas depois que o banco já foi atualizado
      await A.removerFotos(estado.fotosRemover).catch(() => {});
      limparEscolhidas();
      $('diaStatus').textContent = 'Dia salvo às ' + new Date().toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }) + ' com ' + finais.length + ' foto(s).';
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
        estado.dia = linhas[0] || { legenda: '', tecnicos: {}, gestor_intro: '', sem_foto: false, imagem_path: null, imagens: [] };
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
    const estiloBotao = 'padding:9px 16px;border-radius:999px;text-decoration:none;';
    let acoes = '';
    if (c.eu && c.telefone) {
      // teste: manda uma mensagem de teste para o próprio número (não vai para ninguém mais)
      const lista = M.testes || [];
      const modeloTeste = lista.length ? lista[Math.floor(Math.random() * lista.length)] : M.teste;
      const textoTeste = renderizar(modeloTeste, c.nome_farol, '');
      acoes += '<a class="ghost" target="_blank" rel="noopener" style="' + estiloBotao + 'border:1px solid var(--borda);color:var(--texto)" href="https://wa.me/' + (c.telefone.startsWith('55') ? c.telefone : '55' + c.telefone) + '?text=' + encodeURIComponent(textoTeste) + '">Enviar teste para mim</a>';
    }
    if (texto) {
      if (c.papel !== 'grupo' && c.telefone) acoes += '<a class="primario" style="' + estiloBotao + 'color:#fff" target="_blank" rel="noopener" href="https://wa.me/' + (c.telefone.startsWith('55') && c.telefone.length >= 12 ? c.telefone : '55' + c.telefone) + '?text=' + encodeURIComponent(texto) + '">Abrir no WhatsApp</a>';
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

  // baixa as fotos salvas uma a uma (o navegador pode pedir permissão para downloads múltiplos)
  $('btnBaixarFoto').addEventListener('click', async () => {
    const caminhos = (estado.dia && (estado.dia.imagens || [])).length ? estado.dia.imagens : (estado.dia && estado.dia.imagem_path ? [estado.dia.imagem_path] : []);
    if (!caminhos.length) return avisar('Este dia não tem foto salva.');
    try {
      for (let i = 0; i < caminhos.length; i++) {
        const url = await A.linkFoto(caminhos[i]);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'farol-' + estado.dataDia + '-' + (i + 1) + '.' + caminhos[i].split('.').pop();
        document.body.appendChild(a); a.click(); a.remove();
        await new Promise((r) => setTimeout(r, 600));
      }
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

  // ───── leitura sem custo: o dono usa o próprio Claude (assinatura) e cola a resposta aqui ─────
  const PROMPT_CLAUDE = [
    'Você vai ler as fotos do "Farol de Manutenção" anexadas nesta mensagem.',
    'Leia somente o que está visível. Não invente números. Se algo não estiver legível, use null.',
    '',
    'Responda APENAS com um JSON válido, sem texto antes ou depois, neste formato:',
    '{',
    '  "referencia": "DD/MM/AAAA ou null",',
    '  "data_d1": "DD/MM/AAAA ou null",',
    '  "mes_programadas": número ou null,',
    '  "mes_realizadas": número ou null,',
    '  "d1_programadas": número ou null,',
    '  "d1_realizadas": número ou null,',
    '  "hoje_total": número ou null,',
    '  "hoje_realizadas": número ou null,',
    '  "notas_total": número ou null,',
    '  "tecnicos": {',
    '    "Nome do técnico": "mensagem com as ordens pendentes de D-1 e as ordens de hoje dessa pessoa"',
    '  }',
    '}',
    '',
    'Regras para a mensagem de cada técnico:',
    '- Liste o número da ordem (12 dígitos), a descrição e o status.',
    '- Ordem concluída não entra como pendência em D-1.',
    '- Não escreva o status "Parcial".',
    '- Se a descrição estiver cortada na imagem, termine com reticências.',
    '- Sem ordens em D-1: "Nenhuma pendência identificada."',
    '- Sem ordens hoje: "Nenhuma ordem programada para hoje."',
  ].join('\n');

  function copiarTexto(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    const ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error('copie manualmente'));
  }
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  $('btnCopiarInstrucoes').addEventListener('click', async () => {
    try { await copiarTexto(PROMPT_CLAUDE); avisar('Instruções copiadas. Cole no chat do Claude junto com as fotos.'); }
    catch (e) { avisar('Não consegui copiar. Tente de novo.'); }
  });

  function aplicarRespostaClaude() {
    const status = $('respostaStatus');
    const bruto = $('respostaClaude').value;
    const ini = bruto.indexOf('{');
    const fim = bruto.lastIndexOf('}');
    if (ini < 0 || fim < ini) { status.textContent = 'Não achei o JSON na resposta. Cole a resposta inteira.'; return; }
    let d;
    try { d = JSON.parse(bruto.slice(ini, fim + 1)); }
    catch (e) { status.textContent = 'O JSON está com erro de formatação. Peça ao Claude para refazer só o JSON.'; return; }

    const faltando = [];
    let preenchidos = 0;
    const campos = [
      ['mes_programadas', 'indMesProg'], ['mes_realizadas', 'indMesReal'],
      ['d1_programadas', 'indD1Prog'], ['d1_realizadas', 'indD1Real'],
      ['hoje_total', 'indHojeTotal'], ['hoje_realizadas', 'indHojeReal'],
      ['notas_total', 'indNotas'],
    ];
    for (const [chave, id] of campos) {
      const v = d[chave];
      if (typeof v === 'number' && isFinite(v)) { $(id).value = v; preenchidos++; }
      else faltando.push(chave.replaceAll('_', ' '));
    }
    const iso = (br) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : null; };
    const data = iso(d.referencia);
    if (data) { estado.dataDia = data; $('diaData').value = data; }
    else faltando.push('data (referencia)');

    let tecnicosPreenchidos = 0;
    const naoAchados = [];
    if (d.tecnicos && typeof d.tecnicos === 'object') {
      const caixas = Array.from(document.querySelectorAll('#listaTecnicos textarea'));
      for (const [nome, texto] of Object.entries(d.tecnicos)) {
        const caixa = caixas.find((t) => semAcento(t.dataset.tecnico) === semAcento(nome));
        if (caixa && typeof texto === 'string') { caixa.value = texto; tecnicosPreenchidos++; }
        else naoAchados.push(nome);
      }
    }
    const partes = [preenchidos + ' indicador(es) preenchido(s)'];
    if (tecnicosPreenchidos) partes.push(tecnicosPreenchidos + ' mensagem(ns) de técnico');
    if (faltando.length) partes.push('sem valor: ' + faltando.join(', '));
    if (naoAchados.length) partes.push('nomes sem cadastro: ' + naoAchados.join(', '));
    status.textContent = partes.join('. ') + '. Confira antes de gerar a legenda e salvar.';
  }
  $('btnAplicarResposta').addEventListener('click', aplicarRespostaClaude);

  // ───── arranque ─────
  window.addEventListener('hashchange', rota);
  $('diaData').value = hojeSP();
  aplicarMarca();
  // leitura paga desligada por padrão: esconde o botão e mantém o caminho sem custo
  if (!window.FAROL_CONFIG.funcaoLeitura) $('btnLerFoto').hidden = true;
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
