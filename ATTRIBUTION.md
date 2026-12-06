# Atribuições e licenças de terceiros

O código próprio do VOLTIX está sob MIT (veja `LICENSE`). Abaixo estão as dependências e recursos externos usados, com suas licenças. Versões indicadas são as declaradas nos `package.json`; consulte o `package-lock.json` para a árvore exata.

## Dependências de runtime

| Projeto | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `avr8js` | ^0.21.0 | MIT | Emulação do ATmega328P (CPU, timers, USART, ADC, TWI) |
| `react`, `react-dom` | ^19.1.0 | MIT | Interface |
| `react-router-dom` | ^7.6.0 | MIT | Rotas da SPA |
| `three` | ^0.176.0 | MIT | Renderização 3D |
| `@react-three/fiber` | ^9.1.2 | MIT | Integração React/Three |
| `@react-three/drei` | ^10.0.7 | MIT | Helpers de cena (orbit controls) |
| `monaco-editor` | ^0.52.2 | MIT | Editor de código |
| `zustand` | ^5.0.4 | MIT | Estado do laboratório |
| `lucide-react` | ^0.511.0 | ISC | Ícones |
| `@fontsource-variable/inter` | ^5.2.5 | Pacote MIT; fonte SIL OFL 1.1 | Tipografia Inter |
| `@fontsource/jetbrains-mono` | ^5.2.5 | Pacote MIT; fonte SIL OFL 1.1 | Tipografia JetBrains Mono |
| `fastify` | ^5.3.3 | MIT | Servidor HTTP |
| `@fastify/cors` | ^11.0.1 | MIT | CORS |
| `@fastify/static` | ^8.1.1 | MIT | SPA em produção |
| `@fastify/websocket` | ^11.0.2 | MIT | WebSocket de simulação |
| `zod` | ^3.24.4 | MIT | Validação de schemas |
| `ws` (transitiva via Fastify) | — | MIT | Implementação WebSocket |

## Ferramentas de desenvolvimento

| Projeto | Versão | Licença |
| --- | --- | --- |
| `typescript` | ^5.8.3 | Apache-2.0 |
| `vite` | ^6.3.5 | MIT |
| `@vitejs/plugin-react` | ^4.4.1 | MIT |
| `vitest` | ^3.1.4 | MIT |
| `tsx` | ^4.19.4 | MIT |
| `concurrently` | ^9.1.2 | MIT |
| `@types/*` | — | MIT / Apache-2.0 conforme pacote |
| Playwright (verificação manual) | 1.65.2 | Apache-2.0 |

## Toolchain externo (não distribuído com o código)

| Ferramenta | Versão | Licença | Observação |
| --- | --- | --- | --- |
| `arduino-cli` | 1.6.0 | GPL-3.0 | Executado como processo externo; o VOLTIX não incorpora nem redistribui o binário |
| Arduino AVR core (`arduino:avr`) | 1.8.8 | LGPL-2.1 | Usado para compilar sketches; o HEX resultante pode conter código do core |
| `avr-gcc` / `avr-libc` (via core) | — | GPL/LGPL e permissivas | Compilador e biblioteca C do AVR |
| `bubblewrap` | 0.12.0 | LGPL-2.0+ | Sandbox de compilação, executado como processo externo |

> **Distribuição de firmware:** ao distribuir um `.hex` gerado pelo VOLTIX, o código do núcleo Arduino AVR (LGPL-2.1) faz parte do binário. Cumpra a LGPL (por exemplo, oferecendo o código-fonte correspondente e mantendo os avisos). O código do usuário permanece do usuário.

## Recursos originais do VOLTIX

- **Logo, marca e identidade visual:** original, criada para este projeto. Não usa assets de terceiros.
- **Modelos 3D:** geometria procedural original (placa, protoboard, componentes), baseada em dimensões públicas de datasheets. Não há malhas importadas de bibliotecas de terceiros.
- **Texturas:** geradas em código ( Canvas/`DataTexture` ), originais.
- **Firmware de exemplo:** escrito para o VOLTIX, sem código copiado de bibliotecas externas.
- **Textos e documentação:** originais.

## Marcas

“Arduino”, “Uno”, “Nano” e nomes de placas pertencem à Arduino S.r.l. e/ou a seus respectivos titulares. São usados apenas para identificar compatibilidade e hardware de referência. O VOLTIX não é afiliado, endossado ou patrocinado pela Arduino S.r.l.

“ATmega”, “AVR” e “Microchip” pertencem à Microchip Technology Inc.

## Como atualizar esta lista

Ao adicionar uma dependência:

1. Registre nome, versão, licença e uso nesta tabela.
2. Verifique se a licença é compatível com o uso pretendido.
3. Se a licença exigir aviso ou oferta de fonte, inclua o texto correspondente no repositório.
4. Rode `npm ls` e confira dependências transitivas relevantes.
