// Edge Function: lê até 10 fotos do Farol do dia com o Google Gemini (nível gratuito) e devolve os indicadores.
// A chave fica no secret GEMINI_API_KEY (nunca no navegador). Só o dono consegue usar.
// Privacidade: no plano gratuito do Google, as fotos enviadas podem ser usadas pelo Google para melhorar o serviço.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODELO = Deno.env.get('FAROL_GEMINI_MODELO') ?? 'gemini-3.5-flash-lite';
const MAX_IMAGENS = 10;
const MAX_BASE64_TOTAL = 12 * 1024 * 1024;

const PROMPT = `Estas imagens são do painel "Farol de Manutenção" com a execução de ordens.
Podem ser partes diferentes do mesmo painel ou a mesma tela repetida. Não some duas vezes o mesmo número.
Leia somente o que está visível. Não invente números. Se algo não estiver legível, use null.
Responda apenas com JSON neste formato:
{"referencia":"DD/MM/AAAA ou null","data_d1":"DD/MM/AAAA ou null",
 "mes_programadas":number|null,"mes_realizadas":number|null,
 "d1_programadas":number|null,"d1_realizadas":number|null,
 "hoje_total":number|null,"hoje_realizadas":number|null,
 "notas_total":number|null,
 "tecnicos":{"Nome do técnico":"mensagem com as ordens pendentes de D-1 e as ordens de hoje dessa pessoa"}}
Regras para a mensagem de cada técnico: número da ordem (12 dígitos), descrição e status.
Ordem concluída não entra como pendência em D-1. Não escreva o status "Parcial".
Se a descrição estiver cortada na imagem, termine com reticências.
Sem ordens em D-1: "Nenhuma pendência identificada." Sem ordens hoje: "Nenhuma ordem programada para hoje."`;

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function dataIso(br: string | null | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const token = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;

  const perfil = await fetch(`${url}/rest/v1/perfis?select=papel`, { headers: { apikey: anon, Authorization: token } });
  const linhas = perfil.ok ? await perfil.json() : [];
  if (!Array.isArray(linhas) || !linhas.some((l: { papel: string }) => l.papel === 'dono')) {
    return json({ erro: 'Só o dono pode ler a foto.' }, 403);
  }

  const chave = Deno.env.get('GEMINI_API_KEY');
  if (!chave) {
    return json({ erro: 'Leitura automática não configurada. Use "Copiar instruções" e cole a resposta do seu Claude.' }, 503);
  }

  const corpo = await req.json();
  const lista: { base64: string; tipo: string }[] = Array.isArray(corpo.imagens)
    ? corpo.imagens
    : corpo.imagem_base64 ? [{ base64: corpo.imagem_base64, tipo: corpo.tipo }] : [];
  if (!lista.length) return json({ erro: 'Envie pelo menos uma foto.' }, 400);
  if (lista.length > MAX_IMAGENS) return json({ erro: 'No máximo 10 fotos por leitura.' }, 400);
  const tamanho = lista.reduce((s, i) => s + (i.base64?.length ?? 0), 0);
  if (tamanho > MAX_BASE64_TOTAL) return json({ erro: 'As fotos somadas são grandes demais. Escolha menos fotos.' }, 413);
  for (const i of lista) {
    if (!i.base64 || !['image/png', 'image/jpeg', 'image/webp'].includes(i.tipo)) {
      return json({ erro: 'Cada foto precisa estar em PNG, JPEG ou WEBP.' }, 400);
    }
  }

  const partes = [
    ...lista.map((i) => ({ inline_data: { mime_type: i.tipo, data: i.base64 } })),
    { text: PROMPT },
  ];

  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': chave, 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: partes }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });
  if (r.status === 429) {
    return json({ erro: 'O limite gratuito do Google foi atingido por agora. Tente mais tarde ou use "Copiar instruções".' }, 429);
  }
  if (!r.ok) {
    const detalhe = (await r.text()).slice(0, 300);
    const motivo = r.status === 400 || r.status === 403
      ? 'A chave do Google não foi aceita ou o pedido foi recusado (' + r.status + '). Confira o secret GEMINI_API_KEY.'
      : 'O Google não conseguiu ler agora (' + r.status + ').';
    return json({ erro: motivo + ' Detalhe: ' + detalhe }, 502);
  }

  const resposta = await r.json();
  const texto: string = (resposta.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  const achado = /\{[\s\S]*\}/.exec(texto);
  if (!achado) return json({ erro: 'Não consegui interpretar a resposta. Use "Copiar instruções" como alternativa.' }, 502);
  const dados = JSON.parse(achado[0]);

  return json({
    data: dataIso(dados.referencia),
    lidas: lista.length,
    indicadores: {
      mes_programadas: dados.mes_programadas ?? null,
      mes_realizadas: dados.mes_realizadas ?? null,
      d1_programadas: dados.d1_programadas ?? null,
      d1_realizadas: dados.d1_realizadas ?? null,
      hoje_total: dados.hoje_total ?? null,
      hoje_realizadas: dados.hoje_realizadas ?? null,
      notas_total: dados.notas_total ?? null,
    },
    bruto: dados,
  });
});
