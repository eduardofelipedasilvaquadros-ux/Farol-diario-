// Modelos das mensagens. Variáveis: {saudacao} {primeiro_nome} {nome} {texto}.
// {saudacao} vira Bom dia, Boa tarde ou Boa noite conforme o horário de Brasília.
window.FAROL_MODELOS = {
  // mensagem de cada técnico: o texto do pacote entra em {texto}
  tecnico: '{saudacao}, {primeiro_nome}!\n\n{texto}',
  // gestor: a introdução segue o campo "gestor_intro" do dia, depois a legenda
  gestor: '{texto}',
  // grupo AVP: só a legenda
  grupo: '{texto}',
  // primeira linha da legenda de teste (modo de teste para o próprio dono)
  teste: '[TESTE – seria enviado a {nome}]\n\n{texto}',
  // textos de teste do Farol antigo (um deles é escolhido ao acaso quando não há pacote do dia)
  testes: [
    '{saudacao}, {primeiro_nome}! Este é um teste do Farol Diário, pode ignorar.',
    'Oi, {primeiro_nome}! Mensagem de teste do Farol Diário, não precisa responder.',
    '{saudacao}, {primeiro_nome}. Só testando o envio do Farol Diário por aqui.',
    'Teste do Farol Diário para {nome}. Favor desconsiderar esta mensagem.',
    '{saudacao}, {primeiro_nome}! Verificando o formato do Farol Diário, ignore por favor.',
    'Olá, {primeiro_nome}! Mensagem de teste automática, sem necessidade de retorno.',
  ],
  // introdução padrão do gestor (Farol antigo)
  introGestor: 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario',
};
