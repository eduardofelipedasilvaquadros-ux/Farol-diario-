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
};
