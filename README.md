# Farol diário (versão web)

App estático (HTML, CSS e JS puros, sem build) com Supabase como back-end.

## Estrutura
- `app/`: o site/PWA. Publicar esta pasta na raiz do branch `gh-pages`.
- `app/js/config.js`: URL do Supabase e chave publicável (pública por desenho).
- `app/js/marca.js`: nome, cor e marca.
- `app/js/modelos.js`: modelos das mensagens ({saudacao}, {primeiro_nome}, {nome}, {texto}).
- `sql/`: migrações numeradas. Rodar no SQL Editor, na ordem.
- `supabase/functions/ler-imagem/`: leitura da foto do Farol com a API da Anthropic (opcional).

## Primeira vez
1. Rodar `sql/001_base.sql` e `sql/002_permissoes_funcoes.sql` no SQL Editor do Supabase.
2. No painel do Supabase, em Authentication, desligar o cadastro aberto (Allow new users to sign up) e convidar o dono por e-mail.
3. Depois que a conta do dono existir, rodar o bloco "primeiro dono" no fim do `001_base.sql`, trocando o e-mail.
4. Para ligar a leitura automática da foto: `supabase secrets set ANTHROPIC_API_KEY=...` e deploy da função. Sem isso, o dono preenche os indicadores à mão ou cola a legenda.
5. Publicar `app/` no GitHub Pages (branch `gh-pages`). Sempre que mudar um `.js` ou `.css`, troque o `?v=` no `index.html` e no `sw.js`.

## Envio
O app não envia WhatsApp. Cada contato tem um botão `wa.me` com o texto pronto. O grupo usa "copiar texto" e colar no grupo. A foto é baixada e anexada à mão. "Marcar enviado" grava no histórico.

## Limites do plano Free
Sem backup automático, e o projeto pausa após uma semana sem uso. Vale exportar o banco de vez em quando.

## Atualizações do banco
- `sql/003_contato_eu.sql`: marca o seu número para o botão "Enviar teste para mim".
- `sql/004_varias_imagens.sql`: até 10 fotos por dia. Rodar no SQL Editor depois da versão anterior.
