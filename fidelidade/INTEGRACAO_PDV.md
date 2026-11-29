# Integração com o PDV (Degust One / Linx)

Estado em 2026-11-29. **Não encontrei documentação pública** de API, webhook, exportação de vendas ou
identificação de cliente (CPF/telefone) no Degust One/Degust PDV. As páginas públicas lidas
(Moovcom, notas de versão do Degust PDV 40.0.05 no Linx Share, caso Standard Burger) citam só integração
com apps de delivery (iFood etc.). O Degust é da Linx, então a confirmação é com a Linx.

## O que perguntar à Linx / suporte do Degust (copie e envie)
1. Existe API (REST/SOAP) ou webhook de venda finalizada do Degust PDV/One? Há documentação para integradores?
2. O PDV aceita identificar o cliente na venda (CPF ou telefone) e devolve isso no cupom/exportação?
3. Dá para exportar cupons com itens, valor, data/hora, loja e identificação do cliente (CSV/JSON/SFTP)? Com que atraso?
4. O PDV consegue aplicar desconto ou crédito vindo de sistema externo (consulta antes do pagamento)?
5. Há módulo de fidelidade da Linx (Degust/Linx Fidelidade) e ele permite regras próprias (3º, 7º, 10º quadro)?
6. Custo e prazo de liberação para a franquia (e se a franqueadora precisa autorizar).

## Opções, da mais simples à mais integrada
**A. Sem integração (já pronto).** O caixa digita o valor em `/caixa`. Custo: dupla digitação e risco de o valor não bater com o cupom.

**B. Conciliação por exportação.** Hoje a Boali já extrai cupons do Degust (`boali_cupons_AAAA-MM-DD.json`: loja, data, hora, canal, controle, total_pago, itens). Esse arquivo **não tem CPF nem telefone** (conferido nos arquivos de 28/11), então não dá para saber quem comprou. Serve para auditar: cruzar as compras registradas no caixa (loja, valor, horário) com os cupons do dia e apontar divergências. **Já implementado:** o caixa grava o número do cupom e `scripts/conciliar.js` cruza com o export (ver README). O check-in do cliente é pelo código rotativo do cartão.

**C. Cliente identificado no PDV + exportação.** Se o Degust permitir informar o telefone/CPF na venda e exportar isso, um job diário importa os cupons e registra as compras sozinho (regras de `logic.js`, 1 por dia, mínimo R$ 25 e só canal Balcão). Depende da resposta 2 e 3.

**D. API/webhook em tempo real.** O PDV chama `POST /api/pdv/compra` ou consulta o prêmio antes do pagamento, e o desconto sai direto no cupom. É o ideal, mas depende das respostas 1 e 4.

## Recomendação
Testar o piloto com **A** em uma loja, construir **B** em paralelo (mede o erro de digitação) e mandar as perguntas acima à Linx para decidir entre C e D.
