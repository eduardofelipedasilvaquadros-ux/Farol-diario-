// Edge Function: lê a foto do Farol do dia com a API da Anthropic e devolve só os indicadores.
// A chave fica no secret ANTHROPIC_API_KEY (nunca no navegador). Só o dono consegue usar.
// Custo: cobrado na conta de API da Anthropic, por uso. Não sai da assinatura do Claude.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODELO = Deno.env.get('FAROL_MODELO') ?? 'claude-sonnet-5-5';

const PROMPT = `Esta imagem é o painel "Farol de Manutenção" com a execução de ordens.
Leia SOMENTE os números e a data. Não invente. Se um número não estiver legível, use null.
Responda apenas com JSON neste formato:
{"referencia":"DD/MM/AAAA ou null","data_d1":"DD/MM/AAAA ou null",
 "mes_programadas":number|null,"mes_realizadas":number|null,
 "d1_programadas":number|null,"d1_realizadas":number|null,
 "hoje_total":number|null,"hoje_realizadas":number|null,
 "notas_total":number|null}`;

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

  // quem chama precisa ser o dono (a própria linha em perfis é lida com o token do usuário)
  const perfil = await fetch(`${url}/rest/v1/perfis?select=papel`, { headers: { apikey: anon, Authorization: token } });
  const linhas = perfil.ok ? await perfil.json() : [];
  if (!Array.isArray(linhas) || !linhas.some((l: { papel: string }) => l.papel === 'dono')) {
    return json({ erro: 'Só o dono pode ler a foto.' }, 403);
  }

  const chave = Deno.env.get('ANTHROPIC_API_KEY');
  if (!chave) return json({ erro: 'Leitura automática não configurada (falta o secret ANTHROPIC_API_KEY).' }, 503);

  const { imagem_base64, tipo } = await req.json();
  if (!imagem_base64 || !['image/png', 'image/jpeg', 'image/webp'].includes(tipo)) {
    return json({ erro: 'Envie a imagem em base64 (PNG, JPEG ou WEBP).' }, 400);
  }

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 600,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: tipo, data: imagem_base64 } },
          { type: 'text', text: PROMPT },
        ],
      }],
    }),
  });
  if (!r.ok) return json({ erro: 'A API da Anthropic recusou a leitura (' + r.status + ').' }, 502);

  const resposta = await r.json();
  const texto: string = (resposta.content ?? []).map((b: { text?: string }) => b.text ?? '').join('');
  const achado = /\{[\s\S]*\}/.exec(texto);
  if (!achado) return json({ erro: 'Não consegui interpretar a resposta da leitura.' }, 502);
  const dados = JSON.parse(achado[0]);

  return json({
    data: dataIso(dados.referencia),
    indicadores: {
      mes_programadas: dados.mes_programadas ?? null,
      mes_realizadas: dados.mes_realizadas ?? null,
      d1_programadas: dados.d1_programadas ?? null,
      d1_realizadas: dados.d1_realizadas ?? null,
      hoje_total: dados.hoje_total ?? null,
      hoje_realizadas: dados.hoje_realizadas ?? null,
      notas_total: dados.notas_total ?? null,
    },
  });
});
