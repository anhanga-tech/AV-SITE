# React Doctor · [#2329](https://github.com/anhanga-tech/AV-SITE/issues/2329)

## Medição de 2026-12-22

- **Versão:** `react-doctor` 0.9.23, action `millionco/react-doctor` v2.4.0.
- **Escopo:** projeto inteiro (`mode: full`), regras padrão.
- **Antes:** `main` em `ef9b7c4b`, [execução 51196507809](https://github.com/anhanga-tech/AV-SITE/actions/runs/51196507809): nota 76, 11 erros, 15 alertas.
- **Depois das correções:** 0 erros e os mesmos 15 alertas, em scan local com `--no-score --no-supply-chain`. A nota nova sai na primeira execução da `main` após o merge.

Relatórios atuais: [execuções na `main`](https://github.com/anhanga-tech/AV-SITE/actions/workflows/react-doctor.yml?query=branch%3Amain+event%3Apush+is%3Asuccess). A nota fica no resumo de cada execução e no status do commit.

## Triagem dos 11 erros

| Regra | Ocorrências | Conclusão | Mudança |
| --- | ---: | --- | --- |
| `no-layout-property-animation` | 9 em `WaitlistFormMessages.tsx` | Confirmado: `height` recalcula o layout a cada quadro | Entrada e saída com opacidade e `y` |
| `no-ref-current-in-render` | 1 em `ReviewAvatar.tsx` | Confirmado: escrita em ref durante o render | A falha fica em estado, ligada à URL em uso |
| `effect-needs-cleanup` | 1 em `useIntersectionObserver.ts` | Falso positivo: o cleanup já chamava `unobserve` no único elemento | Trocado por `disconnect()`, mais simples e reconhecido pela regra |

Nenhuma regra foi desligada ou suprimida. Falsos positivos entre os alertas ficam em [`.react-doctor/false-positives.md`](../../.react-doctor/false-positives.md).

## Bloqueio em PRs

O check falha quando a PR introduz um diagnóstico de severidade `error` em relação à base comum com a `main`. Alertas e achados anteriores não bloqueiam. Na `main`, o scan é completo e informativo.

A versão vem do `package.json`: uma regra nova só passa a valer quando a dependência é atualizada.

Casos simulados com as flags da action, sobre a `main` ainda com os 11 erros:

| Mudança na PR | Saída |
| --- | --- |
| Trocar uma classe em arquivo com 9 erros antigos | 0, sem achados |
| Deslocar as linhas desses 9 erros | 0, sem achados |
| Acrescentar outra escrita em ref no `ReviewAvatar.tsx`, que já tinha uma | 1, só o erro novo |
| Criar arquivo com animação de `height` | 1, 2 erros |
| Acrescentar só alertas | 0, 2 alertas |

Se o achado for falso positivo, usar `react-doctor-disable-next-line <regra>` com o motivo e registrar a forma do código em `false-positives.md`.
