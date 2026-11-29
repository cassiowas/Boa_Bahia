# Brief: Fidelidade Boali

Programa de fidelidade do balcão Boali. O cliente entra por um site simples, confirma pelo WhatsApp e acompanha um cartão de 10 quadros. No caixa, só diz o telefone.

Anexos que acompanham este brief:
- `logic.js`: regras do programa já testadas (ciclo, prêmios, validade, 1 compra por dia). Usar como especificação executável.
- Foto do cartão físico da franqueadora (creme, 10 quadros verdes arredondados, rodapé "*saladas, wraps, bowls, crepes, sanduíches ou burritos"). É a referência visual.
- Protótipo navegável: https://claude.ai/artifact/8LxRee1oofRbgL9WNvFm4p (abas Caixa, Cliente, Painel, Simulador; dados fictícios).

## 1. Fluxo do cliente

1. Escaneia o QR Code do balcão e abre `/participar`.
2. Digita o nome, marca o aceite e toca em **Entrar pelo WhatsApp**.
3. O WhatsApp abre com a mensagem pronta: "Quero participar do Fidelidade Boali. Meu nome é {nome}. Código {código}". O cliente só toca em enviar.
4. De volta ao site, a tela consulta a matrícula pelo código (a cada 2 s, por até 60 s). Quando o WhatsApp recebe a mensagem, aparece o cartão: "Pronto, {nome}! Seu cartão está ativo."
5. Depois, o cliente volta ao cartão por um link pessoal que a Boali envia na conversa (`/c/{token}`). Sem login e sem instalação.
6. Quando completa o 3º, 7º ou 10º quadro, o cartão mostra "{prêmio} habilitado. Na próxima compra, é só passar o telefone no caixa", com a validade.

O site não conhece o telefone do cliente. Quem traz o telefone é o WhatsApp (webhook de mensagem recebida), e o código da mensagem liga a pessoa à matrícula.

## 2. Regras do programa

| Item | Regra |
|---|---|
| Compra que conta | Balcão, saladas, wraps, bowls, crepes, sanduíches ou burritos, a partir de R$ 25 (parâmetro) |
| Limite | 1 compra por dia por cliente |
| Cartão | 10 quadros. Cada compra preenche 1 |
| 3º quadro | Habilita 15% de desconto na compra seguinte |
| 7º quadro | Habilita suco grátis (valor de referência R$ 12) na compra seguinte |
| 10º quadro | Habilita R$ 45 em consumo na compra seguinte. Ao usar, o cartão recomeça |
| Validade | 15 dias por prêmio. Um prêmio por compra. Prêmio novo substitui um anterior não usado |
| Consentimento | Sem aceite, a compra não conta |

Todos os valores são parâmetros de configuração, não constantes no código.

## 3. Telas

- **Cliente:** `/participar` (nome, aceite, botão), tela de espera do WhatsApp, `/c/{token}` (cartão). Mobile primeiro, fundo creme, quadros verdes arredondados 7:4, quadros de prêmio em dourado com ícone de presente. Texto em português, frases curtas, botões com verbo. Acessível: foco visível, contraste AA, respeita redução de movimento.
- **Caixa:** login simples por loja. Busca por telefone ou nome, valor da compra, aplicar prêmio, registrar. Mostra o resultado (desconto, quanto o cliente paga, prêmio liberado).
- **Painel:** clientes por etapa, compras em 30 dias, prêmios concedidos e vencidos, lista de reativação (20 dias ou mais sem comprar) com mensagem pronta.

## 4. Dados (sugestão)

- `customers`: id, phone (E.164, único), name, token (aleatório, 128 bits), cycle, pending_reward, pending_until, cycles_completed, created_at.
- `purchases`: id, customer_id, store_id, amount, reward_applied, discount, free_item_value, created_at.
- `consents`: customer_id, channel, text_version, message_id, created_at, revoked_at.
- `enrollments`: code, name, status (aguardando, ativo), customer_id, expires_at.

## 5. WhatsApp

- **Piloto manual:** número de WhatsApp Business no app. A equipe vê a mensagem, cadastra o cliente e envia o link do cartão.
- **Produção:** WhatsApp Business Platform (Cloud API). Webhook de mensagem recebida cria o cliente e responde com o link. Mensagens de oferta e reativação usam templates aprovados. Há cobrança por mensagem (confirmar a tabela atual). Todo envio tem opção de sair; a resposta "SAIR" revoga o consentimento.
- Frequência máxima de ofertas: 1 a 2 por semana.

## 6. LGPD

- Base legal: consentimento, registrado com texto, versão, data e mensagem.
- Coletar só nome e telefone. Mostrar no cartão apenas o primeiro nome e os 4 últimos dígitos.
- Exclusão sob pedido, no balcão ou por mensagem. Política de privacidade com link na tela de cadastro.
- Token do cartão não adivinhável. Nada de dados pessoais em URL além do token.
- Definir com a franqueadora quem é o controlador dos dados.

## 7. Integração com o PDV (Degust One)

A verificar com o fornecedor: existe API ou exportação por cupom com telefone ou CPF? Enquanto não houver, o caixa registra a compra na tela do programa.

## 8. Critérios de aceite

1. O cliente novo conclui o cadastro em menos de 30 segundos e vê o cartão ativo.
2. A 3ª compra habilita 15%, a 4ª aplica (R$ 40 vira R$ 34) e o prêmio some.
3. A 7ª habilita suco grátis. A 10ª habilita R$ 45. A 11ª usa o crédito (limitado ao valor da compra) e o cartão recomeça.
4. Compra abaixo do mínimo, segunda compra no mesmo dia ou cliente sem aceite são recusadas com mensagem clara.
5. Prêmio com mais de 15 dias não é aplicado e aparece como vencido.
6. Exclusão apaga cliente, compras e consentimentos.
7. Os testes de `logic.js` passam no novo código.

## 9. Decisões em aberto

- Dono dos dados e regras da rede sobre desconto e canal próprio (franqueadora).
- Se o R$ 45 vale em qualquer compra ou só acima de um valor mínimo (a simulação mostra que o mínimo reduz o ponto de empate de ~19% para ~14% de aumento de frequência).
- Número de WhatsApp Business da loja.
- Critério de decisão do piloto: frequência dos membros acima do ponto de empate, medida antes e depois e contra clientes que não aderiram.
