// Configuração do Farol diário. Só valores públicos aqui: nada de chave secreta neste arquivo.
window.FAROL_CONFIG = {
  supabaseUrl: 'https://hbfksbwqltzlyehtauje.supabase.co',
  // chave publicável (pode ficar no navegador; a segurança está no RLS e nas funções)
  supabaseKey: 'sb_publishable_ZjtehToUHubSwUQQB_90_Q_-NdfMBPJ',
  bucket: 'farol-imagens',
  // Edge Function que lê o print do Farol com a API da Anthropic. Vazio = leitura automática desligada
  // (o dono preenche os indicadores à mão ou cola a legenda pronta).
  funcaoLeitura: 'ler-imagem',
  fusoHorario: 'America/Sao_Paulo',
};
