# Fidelidade Boali

Programa de fidelidade do balcão: cartão de 10 quadros, cadastro confirmado pelo WhatsApp, tela de caixa e painel.
Especificação completa em [`BRIEF.md`](BRIEF.md). As regras vivem em [`src/logic.js`](src/logic.js) (puro, testado).

Sem dependências externas: Node 22.5+ (usa `node:sqlite`).

```
cd fidelidade
npm test        # regras (critérios de aceite 2–5) e fluxo ponta a ponta
npm start       # http://localhost:3000
```

## Telas
| Rota | Quem | O que faz |
|---|---|---|
| `/participar` | cliente | nome, aceite, botão "Entrar pelo WhatsApp", espera (consulta a cada 2 s por 60 s) |
| `/c/{token}` | cliente | cartão de 10 quadros, prêmio habilitado e validade, "Apagar meus dados" |
| `/caixa` | loja | busca por telefone/nome, valor, aplicar prêmio, registrar; ativação manual por código (piloto) |
| `/painel` | admin | clientes por etapa, compras em 30 dias, prêmios, lista de reativação com mensagem pronta |
| `/simulador` | admin | quanto o programa precisa render: ponto de empate de frequência, resultado mensal, custo dos prêmios (usa `Fid.simulate`) |
| `/privacidade` | cliente | rascunho da política (revisão jurídica pendente) |

## Check-in e validação da compra (sem integração com o PDV)
1. **Check-in:** o cartão do cliente mostra um código de 6 dígitos que muda a cada 30 s (HMAC do token). O caixa digita o código na busca e o cliente aparece com "check-in confirmado". Sem o código, o caixa vê um aviso de que o cliente não foi confirmado (a busca por telefone continua funcionando).
2. **Nº do cupom:** o caixa informa o número do cupom do PDV ao registrar. Fica salvo na compra e o mesmo cupom não vale duas vezes na mesma loja. `FIDELIDADE_EXIGE_CUPOM=0` torna o campo opcional.
3. **Conciliação diária:** `node --no-warnings scripts/conciliar.js ~/Downloads/boali_cupons_AAAA-MM-DD.json [--campo controle]` cruza as compras do caixa com os cupons exportados e lista: cupom inexistente, valor diferente, canal fora do Balcão, cupom não finalizado, data diferente. Falta confirmar qual campo do export é o número que aparece no cupom impresso (`controle`, `controle_pdv` ou `sls_controle`); use `--campo`.

## Configuração (variáveis de ambiente)
| Variável | Para quê |
|---|---|
| `FIDELIDADE_SECRET` | assina o cookie de sessão (obrigatória em produção) |
| `FIDELIDADE_LOJAS` | `id:Nome:senha;id2:Nome2:senha2` (usuários do caixa) |
| `FIDELIDADE_ADMIN_SENHA` | senha do painel |
| `FIDELIDADE_BASE_URL` | URL pública, usada nos links `/c/{token}` |
| `FIDELIDADE_EXIGE_CUPOM` | `0` deixa o número do cupom opcional no caixa |
| `FIDELIDADE_DB` | caminho do SQLite (padrão `data/fidelidade.db`) |
| `WHATSAPP_NUMERO` | número da loja para o link `wa.me` |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | Cloud API (resposta automática). Sem eles, a resposta só vai para o log (piloto manual) |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | verificação e assinatura do webhook `/webhook/whatsapp` |

Em desenvolvimento há padrões (`boali` para as lojas, `admin` para o painel). Em `NODE_ENV=production` eles não existem.

## Pendências (do brief)
Dono dos dados com a franqueadora, regra do R$ 45 (mínimo de compra), número de WhatsApp Business, integração com o PDV Degust One e templates aprovados de oferta/reativação.

## Teste local rápido
1. `cd fidelidade && npm start` e abrir http://localhost:3000/participar (no celular, use o IP do computador e `FIDELIDADE_BASE_URL=http://IP:3000`).
2. Preencher o nome e tocar em "Entrar pelo WhatsApp". Sem WhatsApp real, simule a mensagem recebida:
   `curl -X POST localhost:3000/webhook/whatsapp -H 'Content-Type: application/json' -d '{"entry":[{"changes":[{"value":{"messages":[{"from":"5511999990000","id":"x","text":{"body":"Código ABC123"}}]}}]}]}'` (troque pelo código mostrado na tela). A tela vira o cartão sozinha.
3. `/caixa` (usuário `butanta_shopping`, senha `boali`): buscar `9990000`, registrar compras de R$ 30 em dias diferentes. Para simular dias, apague o arquivo `data/fidelidade.db` ou use outro cliente (a regra de 1 compra por dia vale).
4. `/painel` e `/simulador` (usuário `admin`, senha `admin`).

Integração com o PDV: ver [`INTEGRACAO_PDV.md`](INTEGRACAO_PDV.md).
