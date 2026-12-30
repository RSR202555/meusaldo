# MeuSaldo

Sua vida financeira sob controle. App de finanças pessoais em React, TypeScript e Supabase.

## Colocar para funcionar

1. Crie um projeto em [supabase.com](https://supabase.com).
2. No **SQL Editor**, execute os arquivos de `supabase/migrations`, um por vez e na ordem do nome:
   `..._schema.sql`, `..._views.sql`, `..._functions.sql`. Eles criam tabelas, regras de acesso (RLS), views, funções e as categorias padrão de cada usuário.
   Com a CLI do Supabase, `supabase link` e `supabase db push` fazem o mesmo.
3. Copie `.env.example` para `.env.local` e preencha:

   | Variável | Onde encontrar |
   |---|---|
   | `VITE_SUPABASE_URL` | URL do projeto, em Project Settings |
   | `VITE_SUPABASE_ANON_KEY` | chave **pública** (publishable/anon), em API Keys |

   Nunca use a chave `secret`/`service_role` no app: tudo que começa com `VITE_` vai para o navegador.
4. Em **Authentication > URL Configuration**, defina a Site URL e inclua `http://localhost:5173/redefinir-senha` (e o endereço de produção) em Redirect URLs. Sem isso, o link de recuperar senha não funciona.
5. `npm install` e `npm run dev`. Abra http://localhost:5173 e crie sua conta.

Para uso individual, depois de criar sua conta desligue novos cadastros em **Authentication > Sign In / Providers**.

## Experimentar sem Supabase

Em dois terminais: `npm run dev:api` e `npm run dev:demo`. O primeiro sobe um PostgreSQL embarcado, com as mesmas migrations. Os dados ficam em memória e somem ao encerrar. É só para testes: não tem segurança de senha.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | desenvolvimento |
| `npm test` | testes, incluindo as regras financeiras em PostgreSQL real |
| `npm run lint` / `npm run typecheck` | qualidade |
| `npm run build` | produção em `dist/` (com PWA) |

Na hospedagem, configure as duas variáveis e redirecione todas as rotas para `index.html`.

## Regras financeiras

- **Saldo** = saldo inicial + tudo que entrou e saiu desde a data dele, até hoje. É sempre calculado, nunca gravado.
- **Conta a pagar é uma despesa pendente** e conta a receber, uma receita pendente. Pagar muda o status do mesmo registro, então não existe duplicação. "Atrasado" é derivado do vencimento.
- **Receitas e despesas** são somadas por competência e incluem as pendentes; as canceladas ficam fora.
- **Cartão**: a compra é a despesa; pagar a fatura só tira dinheiro da conta. Em Configurações dá para escolher se a compra parcelada conta inteira na data da compra (padrão) ou parcela a parcela.
- **Salário**: a página Salário lança o valor uma vez por mês, no dia escolhido, como receita pendente. Conta em Receitas no mês do recebimento; o saldo só muda ao confirmar.
- **Valor da fatura**: dá para informar só o total, sem detalhar as compras. O app lança a diferença para as compras já registradas naquela fatura, como despesa no mês do vencimento. Se detalhar compras depois, informe o total de novo para recalcular.
- **Fatura**: compra no dia do fechamento vai para a próxima. Aberta (antes de fechar), Fechada, Pendente de pagamento (até 5 dias do vencimento ou paga em parte), Paga, Atrasada.
- **Parcelas** somam sempre o valor exato: os centavos que sobram vão para as primeiras.
- **Metas** reservam dinheiro que já existe. O aporte não muda saldo e não passa do saldo livre da conta vinculada.
- **Dívidas**: as parcelas contam como despesa quando pagas, a menos que você desligue isso. Empréstimo depositado em conta soma ao saldo sem virar receita.
- **Patrimônio** = contas − cartões − dívidas.

## Estrutura

```
supabase/migrations   tabelas e RLS, views de cálculo, operações atômicas
src/features          uma pasta por módulo
src/components        ui (shadcn), shared e layout
src/hooks/queries.ts  todas as leituras e o useAction, por onde passa toda escrita
src/lib               datas, dinheiro, período, recorrência
tests                 regras financeiras, segurança e backend local
```

Cada usuário só enxerga os próprios dados: a RLS vale em todas as tabelas, e faturas, parcelas e pagamentos só são gravados pelas funções do banco.

## Publicação na Vercel

- Site: https://meusaldo-omega.vercel.app (projeto `meusaldo`). A configuração fica em `vercel.json`.
- Variáveis no projeto da Vercel: `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública).
- O projeto não está ligado a um repositório Git: mudanças locais só vão ao ar com uma nova publicação (`npx vercel deploy --prod`; no primeiro uso, vincule ao projeto `meusaldo` existente).
- No Supabase, em **Authentication > URL Configuration**, use `https://meusaldo-omega.vercel.app` como Site URL e inclua em Redirect URLs `https://meusaldo-omega.vercel.app/**` e `http://localhost:5173/**`.
