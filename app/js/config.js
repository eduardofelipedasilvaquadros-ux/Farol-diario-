// Configuração do Farol diário. Só valores públicos aqui: nada de chave secreta neste arquivo.
window.FAROL_CONFIG = {
  supabaseUrl: 'https://hbfksbwqltzlyehtauje.supabase.co',
  // chave publicável (pode ficar no navegador; a segurança está no RLS e nas funções)
  supabaseKey: 'sb_publishable_ZjtehToUHubSwUQQB_90_Q_-NdfMBPJ',
  bucket: 'farol-imagens',
  // Edge Function com o Google Gemini (nível gratuito, chave GEMINI_API_KEY no Supabase). Vazio = desligada: use copiar instruções.
  // (o dono preenche os indicadores à mão ou cola a legenda pronta).
  funcaoLeitura: 'ler-imagem',
  fusoHorario: 'America/Sao_Paulo',
  // ajustes vindos do Farol antigo (painel.js). No app web o envio é um clique por contato,
  // então estes valores ficam como referência para quem quiser voltar ao envio automático.
  ajustes: {
    intervaloEnvioMinSegundos: 5,     // menor pausa entre mensagens no antigo
    intervaloEnvioMaxSegundos: 70,    // maior pausa entre mensagens no antigo
    tempoAlvoLoteSegundos: 570,       // 9,5 min de intervalos no lote inteiro
    maxFotosDia: 6,
    maxPlanilhasDia: 3,
    limiteTextoBreveOrdens: 40,
  },
};
