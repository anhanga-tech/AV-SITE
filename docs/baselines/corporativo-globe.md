# Globo de /corporativo · [#2328](https://github.com/anhanga-tech/AV-SITE/issues/2328)

A prévia SVG mantém as rotas no espaço do globo. O movimento do ponteiro no terço direito do hero solicita o 3D a partir de 1024 px. O SVG fica até a cena estar pronta. Movimento reduzido, economia de dados ou rede efetiva até 3G mantêm a prévia quando o navegador informa essas preferências. Sem a API de rede, a interação continua necessária.

Carregar em ociosidade adiaria o trabalho, mas ainda transferiria o módulo em visitas sem interação. Uma versão exclusivamente SVG eliminaria também o custo posterior, com perda da rotação e das trajetórias animadas. A escolha mantém o 3D opcional. Uma interação precoce ainda pode antecipar seu custo.

## Medição local

Medianas de cinco navegações sem interação por versão, partindo de c3d4d14e. Build Vite com prerender, servido por Vite Preview em localhost. Chromium headless com SwiftShader, 1440 × 900, contexto novo a cada visita, sem limitação artificial de CPU ou rede. Recursos externos bloqueados, inclusive a textura noturna. O resultado mede a página local e exclui o custo de transferência da textura.

Aos quatro segundos após o commit da navegação, somar Network.loadingFinished.encodedDataLength via CDP, ler a última entrada largest-contentful-paint de PerformanceObserver e converter TaskDuration de Performance.getMetrics para ms. TaskDuration mede o tempo ocupado da thread principal, incluindo trabalho de renderização.

| Métrica | Antes | Depois |
| --- | ---: | ---: |
| Bytes transferidos | 1.079.325 | 523.294 |
| LCP | 1.084 ms | 1.064 ms |
| Thread principal | 1.930 ms | 162 ms |

Quatro das cinco visitas finais transferiram 523.294 bytes e uma transferiu 430.752 bytes na janela observada. A variação de LCP é pequena frente à dispersão das amostras. Os ganhos observados concentram-se na transferência e no processamento inicial.

## Orçamento

Após o build, o passo existente de CI `pnpm run test:size` deve encontrar `dist/assets/globe.gl-*.js`. O bundlesize mediu 541,98 KB gzip para `globe.gl-DAEvJgVk.js` com limite de 570 kB. O Vite informou 561,67 kB gzip para o mesmo arquivo. Usar a medida do bundlesize para comparar com o limite.
