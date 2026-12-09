// Edge Function: lê até 10 fotos do Farol do dia com o Google Gemini (nível gratuito) e devolve os indicadores.
// Chave no secret GEMINI_API_KEY. Modelos em FAROL_GEMINI_MODELOS (lista separada por vírgula, opcional).
// Privacidade: no plano gratuito do Google, as fotos enviadas podem ser usadas pelo Google para melhorar o serviço.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODELOS = (Deno.env.get('FAROL_GEMINI_MODELOS') ?? 'gemini-3.5-flash-lite,gemini-2.5-flash')
  .split(',').map((s) => s.trim()).filter(Boolean);
const MAX_IMAGENS = 10;
const LOTE = 4;                       // fotos por chamada: menos carga, menos chance de o Google recusar
const ESPERAS_MS = [1500, 4000];      // tentativas extras com espera crescente quando o Google está ocupado
const MAX_BASE64_TOTAL = 12 * 1024 * 1024;
const CAMPOS_NUMERO = ['mes_programadas', 'mes_realizadas', 'd1_programadas', 'd1_realizadas', 'hoje_total', 'hoje_realizadas', 'notas_total'];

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

class ErroLeitura extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function dataIso(br: string | null | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// chama o Gemini: tenta de novo quando está ocupado e cai para o próximo modelo se um não existir
async function chamarGemini(chave: string, partes: unknown[]): Promise<string> {
  let ultimoStatus = 0;
  let ultimoDetalhe = '';
  for (const modelo of MODELOS) {
    for (let tentativa = 0; tentativa <= ESPERAS_MS.length; tentativa++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': chave, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: partes }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
      });
      if (r.ok) {
        const j = await r.json();
        return (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
      }
      ultimoStatus = r.status;
      ultimoDetalhe = (await r.text()).slice(0, 200);
      if (r.status === 400 || r.status === 403) {
        throw new ErroLeitura(502, 'A chave do Google não foi aceita ou o pedido foi recusado (' + r.status + '). Confira o secret GEMINI_API_KEY. Detalhe: ' + ultimoDetalhe);
      }
      if (r.status === 404) break;                                  // modelo indisponível: tenta o próximo da lista
      if (r.status === 429) break;                                  // limite diário: não adianta insistir
      if (![500, 503].includes(r.status)) break;
      if (tentativa < ESPERAS_MS.length) await new Promise((res) => setTimeout(res, ESPERAS_MS[tentativa]));
    }
  }
  if (ultimoStatus === 429) throw new ErroLeitura(429, 'O limite gratuito do Google foi atingido por hoje. Tente amanhã ou use "Copiar instruções".');
  throw new ErroLeitura(503, 'O Google está ocupado no momento. Tentei de novo e com outro modelo, sem sucesso. Tente em alguns minutos ou use "Copiar instruções".');
}

// junta as respostas de cada lote: primeiro valor válido para os números; linhas únicas para as mensagens
function juntar(lista: Record<string, unknown>[]) {
  const out: Record<string, unknown> = { referencia: null, data_d1: null, tecnicos: {} };
  for (const campo of ['referencia', 'data_d1', ...CAMPOS_NUMERO]) {
    for (const d of lista) {
      if (out[campo] == null && d[campo] != null) { out[campo] = d[campo]; break; }
    }
  }
  const linhas: Record<string, Set<string>> = {};
  for (const d of lista) {
    const t = d.tecnicos as Record<string, unknown> | undefined;
    if (!t || typeof t !== 'object') continue;
    for (const [nome, txt] of Object.entries(t)) {
      if (typeof txt !== 'string') continue;
      linhas[nome] = linhas[nome] ?? new Set<string>();
      for (const l of txt.split('\n').map((x) => x.trim()).filter(Boolean)) linhas[nome].add(l);
    }
  }
  for (const [nome, set] of Object.entries(linhas)) (out.tecnicos as Record<string, string>)[nome] = [...set].join('\n');
  return out;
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

  try {
    const resultados: Record<string, unknown>[] = [];
    for (let i = 0; i < lista.length; i += LOTE) {
      const lote = lista.slice(i, i + LOTE);
      const partes = [
        ...lote.map((f) => ({ inline_data: { mime_type: f.tipo, data: f.base64 } })),
        { text: PROMPT },
      ];
      const texto = await chamarGemini(chave, partes);
      const achado = /\{[\s\S]*\}/.exec(texto);
      if (!achado) throw new ErroLeitura(502, 'Não consegui interpretar a resposta do Google. Use "Copiar instruções" como alternativa.');
      resultados.push(JSON.parse(achado[0]));
    }
    const dados = juntar(resultados);
    return json({
      data: dataIso(dados.referencia as string),
      lidas: lista.length,
      indicadores: Object.fromEntries(CAMPOS_NUMERO.map((c) => [c, dados[c] ?? null])),
      bruto: dados,
    });
  } catch (e) {
    if (e instanceof ErroLeitura) return json({ erro: e.message }, e.status);
    return json({ erro: 'Erro inesperado na leitura: ' + (e as Error).message }, 500);
  }
});
