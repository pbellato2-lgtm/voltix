# Relatório de testes — VOLTIX

**Data:** 2026-12-06 (America/Sao_Paulo, UTC−4)
**Ambiente:** Linux 6.12.118+deb13-amd64, 12 CPUs, Node v26.14.0, npm 11.21.3
**Toolchain:** arduino-cli 1.6.0, núcleo `arduino:avr@1.8.8`, avr8js 0.21.x
**Sandbox:** bubblewrap 0.12.0 (`/usr/bin/bwrap`)
**Navegador de verificação:** Chromium via Playwright 1.65.2 (scripts fora do repositório)

Este relatório registra o que foi executado, com resultados observados. Onde algo não foi testado, está dito explicitamente.

---

## 1. Resultado resumido

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Testes automatizados | `npm test` | **59/59 passando** (4 arquivos, 5,3 s) |
| Typecheck | `npm run typecheck` | **Limpo** nos 4 workspaces |
| Build de produção | `npm run build` | **Sucesso** em 11,16 s |
| Servidor de produção | `node apps/server/dist/index.js` | **HTTP 200**, SPA + API na mesma porta |
| Compilação real | via API/UI | **Sucesso**, ~0,4–0,6 s, HEX válido |
| Execução real | via WebSocket | **Sucesso**, serial e pinos coerentes com o firmware |
| Bancada de dispositivos | Playwright manual | **Passou**: 17 peças, 35 fios, keypad/encoder/PIR/relé/buzzers reagindo ao firmware |
| Entradas e motor | Playwright manual | **Passou**: teclado leu `KEY=5`, encoder somou 3 passos e motor chegou a 117° |
| Bluetooth HC-05 | Playwright manual | **Passou**: pareamento, `STATUS` → `LED=0`, `LED ON` → `LED ligado`, `STATUS` → `LED=1` |
| Bancada 3D | Playwright manual | **Passou**: snap 2,54 mm, nudge com setas, arraste e posição persistida após reload |
| Laboratório USB | Playwright manual | **Passou**: 5 dispositivos, DuckyScript, keylogger, volume e falha de porta |

Nenhum teste foi marcado como “skip”. Nenhuma falha conhecida ficou escondida.

---

## 2. Testes automatizados (59)

### `packages/core/test/core.test.ts` — 19 testes

| Grupo | O que verifica |
| --- | --- |
| Protoboard 830 | 830 furos, quatro trilhos de 50, meia-coluna de 5, trilhos separados em grupos de 25, canal central isolado |
| Netlist | União por fio, união por coluna, separação de trilhos, pares internos do botão, determinismo, GNDs do Uno unificados |
| Regras elétricas | LED direto sem resistor (error), LED com resistor (sem erro), polaridade invertida, curto 5V–GND, botão entre 5V e GND, dois pinos digitais amarrados |
| Serialização | Round-trip de exportação, rejeição de `..` em caminho de firmware, rejeição de fio para pino inexistente, pinos definidos para todo item do catálogo |

### `packages/sim/test/sim.test.ts` — 20 testes

| Teste | Evidência |
| --- | --- |
| HEX real de blink | Parser aceita o arquivo compilado |
| Checksum corrompido | Parser rejeita |
| 220 Ω + LED vermelho | Corrente e tensão dentro do esperado para o modelo de diodo |
| LED direto em 5 V | Overcurrent sinalizado |
| Canais do LED RGB | Cada canal acende de forma independente pela tensão do seu pino |
| Segmentos do display | Cada segmento a–g + DP é decodificado pela tensão real |
| Relé | IN alto fecha COM–NO e abre COM–NC |
| PIR | Saída só dirige o nó quando o módulo está alimentado e há movimento ativo |
| Chama | AO cai com a intensidade e DO comuta no limiar configurado |
| Solo | AO cai com a umidade e DO sinaliza solo seco abaixo do limiar |
| Teclado 4×4 | A tecla ativa fecha a linha e a coluna corretas da matriz |
| Joystick | VRX/VRY entregam tensão proporcional à posição |
| Encoder | Quadratura A/B com pull-ups internos |
| Execução de blink | Firmware real roda e emite serial + transições de pino |
| Botão + LED | Pressão simulada altera o estado elétrico e o LED |
| Ponte Bluetooth: eco | Firmware compilado lê `ping\n` pelo módulo e responde `ECHO:ping`; TX/RX contados em bytes |
| Ponte Bluetooth: descarte | Bytes escritos antes do host conectar não vazam; contador `droppedBytes` sobe |
| Ponte Bluetooth: PIN/baud | PIN errado e baud divergente geram erro de runtime sem parar a CPU |
| Ponte Bluetooth: modo AT | Firmware envia `AT\r\n` e `AT+NAME?\r\n`; módulo responde `OK` e `HC-05` |
| Ponte Bluetooth: BLE | HM-10 fatia 45 bytes em blocos 20+20+5 e o host recompõe o payload |

### `apps/server/test/server.test.ts` — 10 testes

| Teste | Evidência |
| --- | --- |
| Saúde/capacidades | Toolchain, núcleo e sandbox reportados do ambiente real |
| Perfil local | `GET /api/profile` cria/resolve `local-bench`; `PATCH` persiste nome e nível; `/api/auth/me` responde 404 |
| Criação por template | Circuito e firmware persistidos |
| Validação | Curto 5V–GND detectado pela API |
| Conflito de versão | `baseVersion` antiga → 409; versão correta aceita |
| Export/import | `.voltix` reimportado como cópia, circuito preservado |
| Import adulterado | Rejeitado |
| Compilação | `arduino-cli` em sandbox produz HEX e `runId` |
| Placa catalogada | Explicação honesta de que não compila |
| WebSocket | Firmware compilado executa e devolve serial real |

### `apps/web/test/usb.test.ts` — 10 testes

| Grupo | O que verifica |
| --- | --- |
| DuckyScript | `STRING` vira relatórios HID de 8 bytes com Shift correto e ENTER final; `DEFAULT_DELAY`/`DELAY`/`REPEAT`; combos com modificadores e teclas especiais; comando e tecla inválidos são rejeitados; mapa US e layout do relatório |
| Host simulado | GUI+R abre Executar, `cmd` roda e `whoami` responde; rede e comandos codificados ficam bloqueados no histórico; digitação no editor, Backspace e Caps Lock; digitação manual no terminal; diálogo Executar não trava com a janela fechada |

---

## 3. Build e produção

```
✓ built in 11.16s
```

- Chunks principais: `three` 1,15 MB (322 kB gzip), `monaco` 3,31 MB (846 kB gzip), `Lab` 335,7 kB (87,1 kB gzip), `UsbLab` 45,9 kB (14,6 kB gzip) e `index` 131 kB (39 kB gzip).
- O build emite aviso de chunks > 1,6 MB. É esperado (Monaco/Three) e não quebra a aplicação; o laboratório 3D e o laboratório USB são carregados sob demanda.
- O servidor compilado resolve `@voltix/core` e `@voltix/sim` pelo `dist` (exports condicionais). O modo dev resolve pelo fonte (`tsx -C development` + alias do Vite).
- Checagem final do build (`PORT=8899`, banco recém-criado):
  - `GET /` → 200, sem tela de login;
  - `GET /usb` → 200, SPA do laboratório USB;
  - `GET /api/profile` → perfil `local-bench`;
  - `GET /api/catalog/components` → **89 peças** (69 componentes + 20 placas).
- Fluxo completo em produção (rodada anterior, banco existente):
  - projetos antigos foram adotados por `local-bench`;
  - criação de projeto, compilação (**0,57 s**, sandbox) e execução → OK;
  - serial observado: `VOLTIX LED externo`, `LED ligado`, `LED desligado`, …;
  - reload manteve o projeto e a posição das peças.

---

## 4. Cenários E2E de interface (Playwright)

Todos contra a build de produção ou o dev server, sem login e com o perfil local `local-bench`.

### 4.1 Abertura direta e onboarding
`/` abre o dashboard sem login; `/login` e `/register` redirecionam para `/`. A rota `/onboarding` continua disponível como introdução opcional. Nenhum request 401 no console.

### 4.2 Template LED externo
- Compilação: **0,57 s**, **2.048/32.256 bytes**, SHA-256 do HEX exibido.
- Serial real: `LED ligado` / `LED desligado` alternando.
- Inspetor do LED durante execução: **13,0 mA**, **2,13 V**, **65%** de brilho — valores do solver, não animação.
- Osciloscópio e analisador lógico renderizam os canais; o template recém-criado passa nas regras sem problemas (verificado também por código: `validateCircuit` retorna lista vazia).

### 4.3 Template botão + LED
- Compilação: **0,61 s**.
- Serial inicial e após pressão no inspetor: `Pressione o botão`, `botão pressionado`, `botão solto` (repetido a cada pressão).
- Analisador lógico mostra D2 (botão) e D9 (LED), com janela de 2 s.
- Botão 3D: `onPointerDown/Up` envia `{type:'button'}`; validado no código e no fluxo do inspetor.

### 4.4 Fiação pelo inspetor
- Selecionar Uno → pino D8 → selecionar LED → pino `A (ânodo)`.
- Contagem de fios: **5 → 6**; toast “Fio conectado. Netlist recalculada.”
- Undo: **6 → 5**.

### 4.5 Arraste da placa e persistência
- Placa Uno arrastada diretamente no canvas: `{x:0,z:0}` → `{x:17,78,z:−1,27} mm`, snap de 1,27 mm.
- Autosave: versão **v1 → v2**.
- Após reload, a posição da placa continuou `{x:17,78,z:−1,27}`.
- O arraste também vale para a protoboard e demais peças; fios acompanham o ponto movido durante o gesto.

### 4.6 Bug encontrado e corrigido
- Sequência: salvar (autosave) → desfazer → autosave.
- Antes: `409 VERSION_CONFLICT` falso, porque o snapshot de undo trazia a versão antiga.
- Correção: `markSaved` rebasa `version`/`updatedAt` de todas as pilhas de undo/redo.
- Verificação: adicionar peça (v4→v5), desfazer, autosave (v5→v6), **sem modal de conflito**.

### 4.7 Visualização pública e cópia
- Publicar → link `/p/:id` copiado.
- Contexto anônimo: banner “Link de leitura…”, canvas 3D carregado e **Compilar desabilitado**.
- Botões **Editar nesta bancada** (vai para `/lab/:id`) e **Duplicar e editar** no link de leitura; a cópia abriu como `E2E bancada aberta (cópia)`, projeto novo e compilação habilitada.

### 4.8 Fiação, seleção e configurações
- Clique no LED seleciona o LED (o handler mais próximo vence; o plano da protoboard não rouba o clique).
- Clique em área vazia da protoboard seleciona a protoboard.
- Modo fio usa furos reais da protoboard como destino.
- `/settings` mostra apenas **Bancada · Aparência · Toolchain e runtime · Sobre**; nenhum campo de senha ou e-mail.
- Console do navegador sem erros e sem request 401 em `/`, `/lab/:id`, `/p/:id` e `/settings`.

### 4.9 Bancada de dispositivos (projeto `1723f7b7-d532-4cf4-b4aa-7b84f8341941`)

Projeto montado pela API com **17 peças e 35 fios**: LED RGB (3 resistores), display de 7 segmentos, semáforo, relé com LED de carga, PIR, chama, solo, joystick, teclado 4×4, encoder, motor de passo 28BYJ-48 e dois buzzers.

- Compilação e execução reais; o firmware exercita PIR, botão do joystick, relé (D4), buzzers (D5/D6), display (D7, D8, D12, D13, A2–A5), RGB (D9–D11) e lê A0/A1.
- Serial observado: `Bancada de dispositivos pronta`, depois `PIR=0 BTN=0 X=511 Y=511 DIG=0…9` em ciclo — valores reais do ADC e do firmware.
- Inspetor do sensor de solo (alimentado): `Leitura 40%`, `AO 3,00 V`, `DO LOW` — tensão calculada pelo solver a partir de VCC × (1 − umidade).
- Inspetor do sensor de chama (alimentado): `Leitura 0%`, `AO 5,00 V`, `DO LOW`; ao subir a intensidade, AO cai e DO comuta no limiar.
- Inspetor do teclado: segurar a tecla **5** mostra `Tecla 5` e libera ao soltar; a matriz fecha linha/coluna corretas.
- Inspetor do encoder: dois cliques em **horário ⟳** levam a `Posição 2 passos`; fase A/B acompanha a quadratura.
- Inspetor do PIR: **Detectar movimento** muda a saída para `HIGH · movimento` e o runtime mantém a retenção configurada.
- Inspetor do display: `Ativos` lista somente os segmentos com tensão; o valor não é desenhado por roteiro.
- Inspetor de buzzer: estado `silencioso`/`tocando`, frequência medida nas transições; o áudio WebAudio só é liberado após um gesto do usuário.
- Console do navegador: **sem erros** durante carga, compilação, execução e interação.

### 4.10 Entradas e motor de passo (projeto `4eb6a79e-5185-4c02-8ce5-82a3a22c8600`)

Projeto com **7 peças e 22 fios**: teclado 4×4 (linhas D2–D5, colunas D6–D9), encoder EC11 (CLK/DT/SW em D10–D12), motor 28BYJ-48 (IN1–IN4 em A0–A3), buzzer ativo em D13 e LED de status em A4. O firmware real varre a matriz, lê a quadratura e avança as oito fases do motor.

- Compilação e execução: serial `Entradas e motor prontos`, `ENC=0`.
- Tecla **5** pressionada no inspetor: serial `KEY=5` e o motor continuou girando; a leitura só apareceu porque o scan inclui `delay(1)` após baixar a linha — sem esse tempo, o solver entrega o estado elétrico do passo anterior (ver [docs/LIMITACOES.md](docs/LIMITACOES.md)).
- Encoder girado três vezes no inspetor: serial `ENC=1`, `ENC=2`, `ENC=3`; a fase A/B acompanhou.
- Motor: ângulo passou de **42,3°** para **117,0°** e meias-passos de **481** para **1.331** com o firmware alternando as fases; não é animação.
- Console do navegador sem erros.

### 4.11 Laboratório USB (`/usb`)

Cinco dispositivos, todos operando sobre o mesmo host simulado:

| Cenário | Resultado observado |
| --- | --- |
| USB Rubber Ducky | Script com 148 passos executado; o host abre o Bloco de Notas e recebe o texto digitado; relatórios HID e logs coerentes |
| O.MG Cable | Gatilho Wi-Fi executa o payload; keylogger capturou `segredo42` digitado no host |
| Bash Bunny | Switch em modo armazenamento; volume lista `payload.txt`, `loot/` e `tools/` (4 itens) |
| Digispark ATtiny85 | Perfil HID com limite de 6 KB e timing lento; execução respeita o limite declarado |
| USB Killer | Ciclo de carga (~3 s) e falha de porta; botão **Religar porta e host** restaura o host e permite novo ciclo |

- “Conectar ao host”, “Desconectar”, “Executar novamente”, “Ativar keylogger” e “Gatilho Wi-Fi” funcionam por estado real do hook, não por animação.
- Digitação manual no teclado físico do host é aceita no terminal aberto.
- Nenhum comando atinge o sistema operacional: rede e shells codificados são registrados e bloqueados pelo redutor do host.
- Console do navegador sem erros em todos os cenários; scripts persistem em `localStorage`.

### 4.12 Bluetooth HC-05 (projeto `cc358f0f-8081-4a17-9de1-06f3c37e1bd5`)

Projeto com **2 peças e 4 fios**: Uno R3 e HC-05 (`VOLTIX-HC05`, 9600 baud, PIN `1234`), com `VCC`→5 V, `GND`→GND, `TXD`→D0 e `RXD`→D1. O firmware compilado imprime `VOLTIX-BT pronto` no boot e responde `LED ON`, `LED OFF`, `STATUS` e `CMD?<texto>`.

- Compilação e execução reais; o painel abriu com `VCC/GND`, `TXD→D0`, `RXD→D1` em verde, `9600 ✓`, endereço `98:D3:31:EE:27:EF` e `TX 18 B · RX 0 B · descartados 18 B` (o banner de boot saiu antes de existir host — descartado, não inventado depois).
- **Parear e conectar** com PIN `1234` levou o status a `conectado` e registrou `Host SPP pareado e conectado em VOLTIX-HC05`.
- Enviar `STATUS` → `LED=0`; enviar `LED ON` → `LED ligado`; enviar `STATUS` novamente → `LED=1`. Cada resposta atravessou `Serial.read` → firmware → `Serial.print` → UART → host; os contadores fecharam em `TX 44 B · RX 21 B`.
- **Modo AT** alternou para `modo AT` e voltou a `anunciando`; o formulário de dados fica bloqueado nesse modo (o host não injeta AT).
- **Parar simulação** derrubou o host: o painel voltou a `anunciando` e o campo de envio ficou desabilitado.
- Inspetor do HC-05: caixa Bluetooth com estado, endereço, baud, TX/RX, fiação e botões **Conectar**, **Modo AT** e **Painel**; conectar, entrar/sair do AT e desconectar pelo inspetor levou o estado a `anunciando → conectado → modo AT → conectado → anunciando` sem trocar de aba; o botão **Painel** abre a aba Bluetooth.
- Console do navegador sem erros.

### 4.13 Manipulação da bancada 3D

- HUD presente com **Enquadrar**, vista superior, foco, seletor de snap (1,27/2,54/5,08 mm/livre) e dicas.
- Atalhos `0`, `T` e `F` executaram os voos de câmera sem erro; duplo clique foca a peça.
- Snap em **2,54 mm** e nudge com `ArrowRight`: `x` subiu exatamente **2,54 mm** (`144,78` → `147,32`), com Shift usando 5× o passo.
- Arraste do HC-05 a partir de `{x:147,32,z:20,32}` terminou em `{x:162,56,z:20,32}` — múltiplos exatos de 2,54.
- Recarregar a página manteve `{x:162,56,z:20,32}`, confirmando que a posição do arraste entrou no documento e foi salva.
- Abrir o painel de dicas, fechar e alternar para a aba Bluetooth não gerou erros de console.

---

## 5. Verificações de segurança e isolamento

| Item | Como foi verificado | Resultado |
| --- | --- | --- |
| Conflito otimista | Teste de servidor + E2E | 409 com versão do servidor; UI oferece rebase |
| Importação adulterada | Teste de servidor | 422 `IMPORT_REJECTED` |
| Path traversal no firmware | Teste de core | Rejeitado |
| Pino inexistente em fio | Teste de core + import | Rejeitado |
| Bancada local sem login | API + UI + E2E | Todo request pertence a `local-bench`; `/login` redireciona para `/` |
| Projetos antigos adotados | Boot + `GET /api/projects` | Projetos de contas antigas passaram ao perfil local, sem perda |
| Placa sem runtime | Código do hub/teste | Erro explícito, sem simulação falsa |
| Sandbox de compilação | Log da UI/API | `bubblewrap: sem rede, sistema somente leitura, HOME temporário` |
| Limite de corpo | Config/testes | 4 MB; 413 tratado |
| Rate limit de compilação | Código do servidor | 12 compilações / 5 min por perfil local |
| Host USB isolado | Código + E2E | Nenhum comando sai do navegador; rede/PowerShell bloqueados |

O servidor escuta em `127.0.0.1` por padrão. Sem autenticação, expor a porta na rede entrega controle total da bancada; isso está declarado em [docs/LIMITACOES.md](docs/LIMITACOES.md).

---

## 6. O que não foi testado

- Suíte E2E **commitada** — os cenários acima usaram scripts Playwright ad-hoc, não versionados. Não há `npm run test:e2e`.
- Cobertura de código (nenhum relatório de coverage gerado).
- Firefox, Safari e dispositivos móveis reais; apenas Chromium headless.
- Acessibilidade automatizada (axe/Lighthouse).
- Carga, concorrência de muitos usuários, múltiplas réplicas.
- Compilação de sketches com bibliotecas externas — indisponível neste ambiente.
- Upload para placa física (não implementado).
- Áudio do buzzer em navegador sem gesto do usuário (bloqueio de autoplay é esperado).
- Layout DuckyScript fora do teclado US.
- Acesso remoto autenticado (não implementado; use proxy externo).
- Migração de um banco multiusuário preservando separação entre contas — a adoção para `local-bench` é intencional e irreversível no schema atual.
- Scan de teclado sem `delay(1)` entre selecionar a linha e ler as colunas — nesse caso o firmware lê o estado elétrico do passo anterior e atribui a tecla à linha errada.
- Bluetooth com um adaptador/telefone real ou pilha do sistema operacional; o host testado é o painel do VOLTIX.
- Payloads Bluetooth binários na UI (o log decodifica UTF-8; os bytes são preservados no transporte, não na apresentação).
- `SoftwareSerial`/`AltSoftSerial` e módulos Bluetooth ligados fora de D0/D1 (rejeitados de propósito).
- Arraste por toque real (multitoque); a manipulação 3D foi verificada com mouse e teclado.

---

## 7. Limitações de ambiente observadas

1. **Índice de bibliotecas expirado.** O relógio do sistema está em dez/2026; o `arduino-cli` recusa o índice:
   `Error verifying signature: signature expired: is your system clock set correctly?`
   Consequência: somente bibliotecas do núcleo AVR. Não é falha do compilador nem dos sketches.
2. **Sem Docker/sudo.** O isolamento usa `bubblewrap`; se ausente, o servidor cai para processo local com timeout e informa isso na UI.
3. **Node `node:sqlite`** pode emitir aviso experimental conforme a versão; funcional neste ambiente.

---

## 8. Como reproduzir

```bash
npm install
npm test
npm run typecheck
npm run build

# produção local
VOLTIX_DATA_DIR=./data PORT=8787 NODE_ENV=production npm start
```

Para repetir o fluxo funcional da bancada:

1. Abra `/` — não há cadastro nem login.
2. **Novo projeto** → placa Uno R3 → template **LED externo com resistor**.
3. Arraste a placa Uno pela bancada para confirmar que o movimento é salvo.
4. **Compilar** → aguarde o strip verde → **Executar**.
5. Confira o serial, o brilho do LED no inspetor e o osciloscópio.
6. Edite o firmware, salve (Ctrl+S) e compile novamente; o selo “desatualizado” aparece se o circuito mudar depois do build.
7. Crie um projeto com o template **Botão controla LED**, execute e pressione o botão no 3D ou no inspetor.
8. Monte um dispositivo novo (por exemplo PIR em D2, relé em D4, buzzer em D5) e confira os estados no inspetor.
9. Exporte `.voltix` e importe pelo dashboard; o projeto deve abrir como cópia.
10. Na cena, use o HUD para **Enquadrar**, **vista superior** e **focar**; troque o snap para 2,54 mm, arraste uma peça e use as setas para confirmar o nudge.

Para repetir o Bluetooth:

1. Adicione um **HC-05** ao circuito e ligue `VCC`→5 V, `GND`→GND, `TXD`→D0 e `RXD`→D1.
2. Compile um sketch que use `Serial.begin(9600)` e responda a comandos (o projeto `cc358f0f-8081-4a17-9de1-06f3c37e1bd5` é o exemplo executado neste relatório).
3. Abra a aba **Bluetooth**, confira a fiação em verde e o baud `9600 ✓`, digite o PIN `1234` e clique em **Parear e conectar**.
4. Envie `STATUS`, `LED ON` e `STATUS`; as respostas `LED=0`, `LED ligado` e `LED=1` vêm do firmware rodando, não do painel.
5. Entre em **modo AT** e compile um sketch que escreva `AT\r\n`; o módulo responde `OK` e o log mostra a direção `AT` / `placa`.

Para o laboratório USB:

1. Abra `/usb` no menu lateral.
2. Escolha o USB Rubber Ducky, mantenha o exemplo e clique em **Conectar ao host**.
3. Acompanhe os relatórios HID e o texto no Bloco de Notas; use **Executar novamente**.
4. Troque para o O.MG Cable, ative o keylogger, digite no host e clique em **Gatilho Wi-Fi**.
5. Troque para o USB Killer e observe o ciclo de carga e a falha de porta; use **Religar porta e host**.

---

## 9. Conclusão

O VOLTIX entrega o fluxo completo com compilação e execução reais, catálogo de **69 componentes não-placa (89 peças com as 20 placas)**, modelos elétricos e de runtime para os dispositivos novos, Bluetooth HC-05/HC-06/HM-10 como bridge UART real, persistência local sem login e um laboratório USB/HID separado que compila DuckyScript de verdade sem tocar no sistema operacional. As três bancadas de teste — vitrine de dispositivos, entradas/motor e Bluetooth HC-05 — foram compiladas e executadas com firmware real, e o que aparece no inspetor vem do solver e do runtime, não de valores roteirizados. As lacunas estão documentadas e visíveis no produto (placas de catálogo, LCD/OLED/TFT, bibliotecas externas, rádio Bluetooth real, host USB simulado, ausência de multiusuário).

**Riscos residuais mais relevantes:** ausência de E2E versionado; servidor sem autenticação (não expor na rede); dependência de um toolchain externo não empacotado; índice de bibliotecas quebrado por relógio; solver DC não cobrir transistores/MOSFETs; PWM rápido aparece como cintilação e não como duty cycle médio; scan de teclado precisa de ~1 ms de estabilização por linha; Bluetooth é bridge de UART e não substitui teste em rádio/hardware real.
