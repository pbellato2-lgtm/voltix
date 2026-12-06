<div align="center">

# VOLTIX

### BUILD. CODE. SIMULATE.

**A bancada de eletrônica que roda no navegador — e o firmware roda de verdade.**

Monte o circuito em 3D, escreva um sketch Arduino, compile com `avr-gcc` e execute o Intel HEX em um ATmega328P emulado. O LED acende porque o firmware mudou o pino. O Bluetooth devolve os bytes que o `Serial` escreveu. O host USB recebe os relatórios HID que o DuckyScript gerou. **Nada é animação roteirizada.**

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-2ea44f.svg)](LICENSE)
[![Testes: 59/59](https://img.shields.io/badge/testes-59%2F59-2ea44f.svg)](#testes-e-verificação)
[![CI](https://github.com/pbellato2-lgtm/voltix/actions/workflows/ci.yml/badge.svg)](https://github.com/pbellato2-lgtm/voltix/actions/workflows/ci.yml)
[![Node: ≥ 22](https://img.shields.io/badge/node-%E2%89%A522-339933.svg)](https://nodejs.org)
[![Feito para o Code Nexus](https://img.shields.io/badge/Code%20Nexus-competi%C3%A7%C3%A3o-6f42c1.svg)](#feito-para-o-code-nexus)
[![Open source](https://img.shields.io/badge/open%20source-local--first-1f5eff.svg)](#bancada-local-e-sem-login)

[**Repositório**](https://github.com/pbellato2-lgtm/voltix) · [**Demonstração**](#demonstração) · [**Começar em 5 minutos**](#começando-em-5-minutos) · [**Como funciona**](#como-funciona) · [**Limitações honestas**](docs/LIMITACOES.md) · [**Relatório de testes**](TEST-REPORT.md)

</div>

![VOLTIX — bancada 3D com Arduino Uno, HC-05 e o painel de bytes reais da UART](docs/media/bench-3d.png)

---

## O que é o VOLTIX?

O VOLTIX é uma plataforma web **open source (MIT)**, **local-first** e **sem login** para aprender e prototipar eletrônica com firmware de verdade. Ela reúne, em uma única página:

- uma **bancada 3D** em que a placa, a protoboard, os componentes e os fios podem ser movidos com o mouse;
- um **editor Monaco** com arquivos `.ino`, `.h` e `.cpp` adicionais;
- um **compilador Arduino real** (`arduino-cli` + `avr-gcc`) rodando em sandbox;
- um **ATmega328P emulado** (`avr8js`) que executa o HEX compilado, com GPIO, timers, USART e ADC;
- um **solver elétrico DC** (netlist por union-find + análise nodal modificada) que liga os pinos do firmware aos componentes;
- um **bridge Bluetooth** que transporta os bytes reais da UART de hardware para um host SPP/BLE;
- um **laboratório USB/HID** separado, com DuckyScript 1.0, relatórios USB e host simulado.

O objetivo é fechar o ciclo que normalmente exige comprar uma placa, instalar a IDE, queimar componentes e descobrir a fiação errada: **escrever → compilar → executar → medir → corrigir**, tudo no navegador e sem esconder o que não é real.

> **TL;DR para a avaliação:** importe `examples/bluetooth-hc05.voltix`, compile, pareie o HC-05 com o PIN `1234` e envie `STATUS`. O painel mostra `LED=0` vindo do firmware; envie `LED ON` e veja `LED ligado`; envie `STATUS` de novo e veja `LED=1`. São os bytes reais do `Serial`, não uma resposta decorada.

---

## Feito para o Code Nexus

Este repositório foi organizado como **submissão à competição Code Nexus**, uma iniciativa de comunidade para quem aprende construindo. O VOLTIX não é uma maquete de interface: é um projeto de engenharia completo, com domínio elétrico separado da UI, testes automatizados, documentação de arquitetura, limites declarados e um fluxo de avaliação que qualquer pessoa consegue reproduzir em poucos minutos.

### Por que o VOLTIX se encaixa na proposta

| Critério | O que o projeto entrega |
| --- | --- |
| **Criatividade** | Uma bancada de eletrônica 3D que compila e executa firmware real no navegador, com Bluetooth e USB/HID ligados ao código. |
| **Impacto** | Torna o primeiro contato com Arduino acessível: sem hardware, sem instalação de IDE, sem risco de queimar componente, com erros explicados em português. |
| **Execução técnica** | Compilador real em sandbox, emulador AVR, solver MNA, netlist, parser Intel HEX, runtime de UART, parser AT, BLE em blocos de 20 bytes, DuckyScript → relatórios HID. |
| **Usabilidade** | Bancada 3D com snap, atalhos, arraste, câmera e inspetor; UI em PT-BR; sem cadastro; tudo em um comando (`npm run dev`). |
| **Originalidade** | O diferencial não é “simular Arduino” com blocos: é rodar o binário que o `avr-gcc` produziu e refletir o estado elétrico calculado. |
| **Honestidade** | O que não funciona está listado em [docs/LIMITACOES.md](docs/LIMITACOES.md); o relatório de testes mostra o que foi verificado, com números e evidências. |

### Roteiro de avaliação em 5 minutos

1. **Dashboard** (`/`): veja os projetos, o estado do toolchain e o botão de importação `.voltix`.
2. **Catálogo** (`/catalog`): 89 peças, com suporte marcado como **integrado** ou **somente catálogo**.
3. **Bancada**: importe `examples/bluetooth-hc05.voltix`, compile e abra a aba **Bluetooth**.
4. **Pareie** o HC-05 (PIN `1234`) e envie `STATUS`, `LED ON` e `STATUS`; confira as respostas e os contadores TX/RX.
5. **Código**: abra a aba **Código** e veja o sketch que gerou aqueles bytes.
6. **USB/HID** (`/usb`): conecte o Rubber Ducky ao host simulado e execute o payload padrão.
7. **Testes**: rode `npm test` e `npm run build`; o passo a passo está em [Testes e verificação](#testes-e-verificação).

> **O que o projeto não é:** um serviço multiusuário, um rádio Bluetooth real emparelhado com o sistema operacional, um simulador SPICE de transitórios ou uma plataforma que executa comandos no seu computador. Esses limites são intencionais e estão documentados.

---

## Demonstração

### Bluetooth: os bytes reais do firmware

O GIF abaixo foi capturado do app rodando. O firmware do exemplo escreve em `Serial`; o módulo HC-05 transporta os bytes; o host SPP envia comandos de volta. O painel não inventa respostas: ele mostra o que passou pela UART.

![Fluxo Bluetooth — STATUS, LED ON e STATUS com respostas reais do firmware](docs/media/bluetooth-flow.gif)

| Passo | Host envia | Firmware responde | O que prova |
| --- | --- | --- | --- |
| 1 | `STATUS` | `LED=0` | O comando chegou ao `Serial.read()` e o firmware leu o pino 13. |
| 2 | `LED ON` | `LED ligado` | O firmware mudou o pino 13 e confirmation via UART. |
| 3 | `STATUS` | `LED=1` | O estado persistiu no ATmega; a resposta anterior não foi decorada. |

Contadores da sessão: **TX 44 B · RX 21 B · descartados 18 B**. Os 18 bytes descartados são a mensagem de boot `VOLTIX-BT pronto\n`, enviada antes de o host parear — o módulo não tem para quem entregar. Isso também é comportamento real.

![Painel Bluetooth completo — rádio, fiação, PIN, log de bytes e contadores](docs/media/bluetooth-panel.png)

### Bancada 3D

![Bancada 3D com HC-05 selecionado, inspetor e painel Bluetooth](docs/media/bench-3d.png)

A cena é procedural, em milímetros. A placa, a protoboard e os componentes podem ser arrastados; o snap padrão é **1,27 mm** (meio passo de protoboard), com opções de **2,54 mm**, **5,08 mm** ou livre. O HUD mostra câmera, snap e dicas; o inspetor mostra posição, rotação, pinos, rede elétrica e o runtime do componente.

### Modelo 3D e inspetor do HC-05

![HC-05 em close, com shield metálico, antena, LED de estado e inspetor de runtime](docs/media/hc05-model.png)

O HC-05 tem shield metálico, rótulo gravado, antena meandro no PCB, LED de estado animado pelo runtime (anunciando, conectado ou modo AT) e headers com os pinos reais. O inspetor expõe **Nome Bluetooth**, **Baud rate**, **PIN de pareamento**, fiação, endereço, contadores e os botões **Conectar**, **Modo AT** e **Painel**.

### Dashboard, catálogo e código

| Dashboard | Catálogo |
| :---: | :---: |
| [![Dashboard do VOLTIX](docs/media/dashboard.png)](docs/media/dashboard.png) | [![Catálogo com 89 peças](docs/media/catalog.png)](docs/media/catalog.png) |
| Projetos, exemplos, estado do toolchain e importação `.voltix`. | 69 componentes + 20 placas, com suporte honesto por peça. |

| Código e compilação | Laboratório USB/HID |
| :---: | :---: |
| [![Editor Monaco e compilação real](docs/media/code.png)](docs/media/code.png) | [![Laboratório USB com Rubber Ducky](docs/media/usb-lab.png)](docs/media/usb-lab.png) |
| Monaco, arquivos extras, compilação real e resultado com SHA-256. | DuckyScript 1.0, relatórios HID de 8 bytes e host simulado. |

---

## O que está funcionando hoje

- [x] **Compilação real** de sketches Arduino Uno/Nano com `arduino-cli` 1.6.0 e `arduino:avr@1.8.8`.
- [x] **Execução real** do Intel HEX em `avr8js`, com GPIO, Timer0/1/2, USART e ADC.
- [x] **Bancada 3D** com arraste, snap, câmera, atalhos, foco por duplo clique e persistência da posição.
- [x] **Fiação pino a pino** clicando na cena ou pela lista de pinos do inspetor.
- [x] **Solver elétrico DC** com netlist, curto, polaridade, LED sem resistor e canais de RGB, 7 segmentos e semáforo.
- [x] **Serial real** nos dois sentidos, com monitor, envio de linhas e efeito no firmware.
- [x] **Bluetooth HC-05/HC-06 (SPP) e HM-10 (BLE)** como bridge da UART de hardware em D0/D1.
- [x] **Modo AT** do módulo, com comandos escritos pelo firmware e respostas no UART.
- [x] **Validação de PIN, baud, fiação e alimentação** sem derrubar a simulação; erros viram eventos no console.
- [x] **Laboratório USB/HID** com cinco dispositivos, DuckyScript, relatórios e keylogger.
- [x] **Catálogo de 89 peças** (69 componentes + 20 placas), com suporte declarado por peça.
- [x] **Modelos 3D procedurais** para os dispositivos integrados e módulos de comunicação.
- [x] **Persistência local** em SQLite, autosave otimista, histórico, exportação/importação `.voltix`.
- [x] **Visualização pública** somente leitura em `/p/:id`.
- [x] **Sem login, sem nuvem, sem telemetria**: perfil local `local-bench` criado no boot.
- [x] **59 testes automatizados** + E2E Playwright cobrindo compilação, Bluetooth, cena e USB.

---

## Como funciona

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ apps/web — React 19 · Vite · Three.js · react-three-fiber · Monaco · Zustand │
│ bancada 3D · editor · inspetor · painéis (serial, Bluetooth, osciloscópio)    │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ HTTP /api + WebSocket /api/projects/:id/sim
┌───────────────────────────────▼─────────────────────────────────────────────┐
│ apps/server — Fastify 5 · node:sqlite · WebSocket · sandbox de compilação    │
│ perfil local · projetos · catálogo · compilação · artefatos · hub de sessão  │
└───────────────┬──────────────────────────────────────────────┬──────────────┘
                │                                              │
┌───────────────▼──────────────┐              ┌────────────────▼─────────────┐
│ @voltix/core                 │              │ @voltix/sim                  │
│ tipos · catálogo · pinagens  │              │ Intel HEX · solver MNA DC    │
│ netlist · regras · templates │              │ runtime avr8js · UART · BT   │
└───────────────┬──────────────┘              └────────────────┬─────────────┘
                │                                              │
                └──────────────────┬───────────────────────────┘
                                   ▼
                    Circuito + firmware → eventos de runtime
                    (pinos, componentes, tensões, serial, digital)
```

O domínio é independente da UI e do 3D:

- **`@voltix/core`** recebe um `Circuit` e devolve uma `Netlist` + `RuleIssue[]`. Nenhuma regra elétrica vive em um componente React.
- **`@voltix/sim`** recebe o Intel HEX e o circuito, executa o AVR e devolve eventos (`pins`, `components`, `voltages`, `serial`, `digital`, `metrics`).
- **`apps/server`** orquestra o banco, a compilação isolada e o WebSocket; não conhece Three.js.
- **`apps/web`** é uma SPA que desenha o estado que veio do servidor; não simula o AVR.

### O caminho de um sketch

1. O navegador envia o código e o circuito para `POST /api/projects/:id/compile`.
2. O servidor monta um esboço temporário, valida o schema e executa `arduino-cli compile` em `bwrap` (sistema somente leitura, sem rede, `HOME`/`TMPDIR` temporários).
3. O Intel HEX e os metadados (bytes de flash, SHA-256, tempo, isolamento) voltam para a UI.
4. Ao executar, o hub WebSocket cria uma sessão `@voltix/sim` com o HEX e o circuito.
5. O runtime executa a CPU, lê/escreve pinos, dispara timers e USART e calcula a parte elétrica.
6. Eventos de estado atualizam a cena, o inspetor, o serial, o osciloscópio e o painel Bluetooth.

Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/MODELO-ELETRICO.md](docs/MODELO-ELETRICO.md).

---

## Bancada 3D feita para mexer

| Recurso | Como usar |
| --- | --- |
| **Mover peças** | Arraste a peça, a placa ou a protoboard. O marcador mostra origem/destino e as coordenadas em mm. |
| **Snap** | Alterne entre **1,27 mm**, **2,54 mm**, **5,08 mm** ou **livre** no HUD. A preferência fica em `localStorage`. |
| **Câmera** | Arraste o fundo para orbitar, use o scroll para zoom e o HUD para enquadrar. |
| **Atalhos** | <kbd>0</kbd> enquadra, <kbd>T</kbd> vista superior, <kbd>F</kbd> foca a seleção, <kbd>R</kbd> gira 90°. |
| **Nudge** | Setas movem a seleção em um passo do snap; <kbd>Shift</kbd> + seta usa 5×. |
| **Foco** | Duplo clique em uma peça aproxima a câmera. |
| **Fiação** | Clique em **Modo fio**, depois no pino de origem e no destino; ou use a lista de pinos do inspetor. |

Criar fios ainda exige mouse (ou o inspetor); o teclado não cria fios. Essa e outras limitações estão em [docs/LIMITACOES.md](docs/LIMITACOES.md).

---

## Compilação e execução reais

| Etapa | Ferramenta | O que acontece |
| --- | --- | --- |
| Toolchain | `arduino-cli` 1.6.0 | Localizado em `ARDUINO_CLI_PATH`, `.tools/arduino-cli`, `~/.local/bin` ou no `PATH`. |
| Núcleo | `arduino:avr@1.8.8` | Placas `arduino:avr:uno` e `arduino:avr:nano`. |
| Isolamento | `bubblewrap` 0.12 | `--unshare-all`, sistema somente leitura, sem rede, timeout de 75 s; fallback para processo local com aviso na UI. |
| Saída | Intel HEX | Flash, SHA-256, tempo, bytes e logs retornam para a UI. |
| Execução | `avr8js` | ATmega328P @ 16 MHz com GPIO, timers, USART e ADC. |
| Elétrica | MNA DC | Netlist por union-find + solver nodal com iteração de diodo. |

O teste de compilação real só roda quando o toolchain está disponível; sem ele, o teste é ignorado com aviso — nunca “passa” fingindo que compilou.

---

## Simulação elétrica e comportamental

### Dispositivos com modelo elétrico/comportamental

| Área | Dispositivos | O que o runtime expõe |
| --- | --- | --- |
| Iluminação | LED 5 mm, LED RGB | Brilho, cor, corrente, tensão. |
| Display | 7 segmentos | Segmentos acesos, dígito, ponto decimal. |
| Sinalização | Semáforo | Vermelho/amarelo/verde. |
| Atuação | Relé 5 V | Bobina, contato, estado. |
| Sensores | PIR HC-SR501, chama, solo | Movimento, chama, umidade; histerese e limiar. |
| Entrada | Botão, joystick KY-023, teclado 4×4, encoder EC11 | Pressão, eixos, tecla, passos, botão do encoder. |
| Movimento | Motor de passo 28BYJ-48 | Fase, passo, ângulo. |
| Áudio | Buzzer ativo e passivo | Ligado/desligado, frequência, tom (WebAudio). |
| Comunicação | HC-05, HC-06, HM-10 | Fiação, pareamento, baud, PIN, modo AT, TX/RX, BLE. |

### Regras elétricas

O solver reporta severidades honestas (`error`, `warning`, `suspect`, `info`): curto entre 5 V e GND, LED sem resistor, polaridade invertida, pino em curto, componente fora da faixa e níveis de tensão suspeitos. A netlist é calculada a partir da fiação; o inspetor mostra a rede do pino selecionado.

### O que é somente catálogo

LCD 1602/2004, OLED, TFT, matriz de LED, DHT11/22, BME280, BMP280, MQ-2, nRF24L01, RC522, NEO-6M, LoRa, entre outros, aparecem no catálogo e na cena com modelo 3D, mas **não têm modelo comportamental**. Eles não fingem funcionar: a UI e [docs/LIMITACOES.md](docs/LIMITACOES.md) dizem o que está integrado.

---

## Bluetooth de verdade (dentro do que é possível no navegador)

O Bluetooth do VOLTIX **não é um rádio emparelhado com o sistema operacional**. É um bridge fiel da UART de hardware do ATmega: o módulo existe no circuito, tem pinagem, consumo e comportamento; o host SPP/BLE é simulado no runtime. O que passa pelo fio são os bytes que o firmware escreveu.

### Fiação

| Módulo | Pino do módulo | Arduino Uno | Observação |
| --- | --- | --- | --- |
| HC-05 / HC-06 | `VCC` | `5V` | O breakout típico aceita 5 V; o módulo interno é 3,3 V. |
| HC-05 / HC-06 | `GND` | `GND` | Referência comum. |
| HC-05 / HC-06 | `TXD` | `D0` (RX do ATmega) | O TX do módulo entra no RX do Arduino. |
| HC-05 / HC-06 | `RXD` | `D1` (TX do ATmega) | O RX do módulo é 3,3 V; use divisor de tensão se o breakout não tiver level shifter. |
| HM-10 | `VCC` | `5V` (ou 3,3 V, conforme o breakout) | O modelo aceita a alimentação declarada. |
| HM-10 | `GND` | `GND` | Referência comum. |
| HM-10 | `TXD` | `D0` | Cross-over. |
| HM-10 | `RXD` | `D1` | Cross-over. |

### O que o runtime valida

- **Alimentação**: VCC em 5 V (ou 3,3 V no HM-10) e GND comum.
- **Fiação**: `TXD` no `D0` e `RXD` no `D1`; o app detecta inversão e ausência.
- **Baud**: o `baudRate` do módulo precisa bater com `Serial.begin()`; a UI mostra `9600 ✓` ou o erro.
- **PIN**: o PIN do módulo é comparado com o PIN informado no pareamento (padrão `1234` no exemplo).
- **Modo**: dados ou AT; no modo AT, o host não injeta dados — só o firmware pode escrever comandos.
- **Bytes**: cada byte que o firmware escreve em `Serial` vira `TX`; cada byte do host entra no `Serial.read()` como `RX`; o que chega antes do pareamento é contado como descartado.

### Modo AT

O modo AT é comportamento do módulo, não do host. Para o HC-05 responder, o **firmware** precisa escrever o comando em `Serial`, terminado em `\r\n`. O painel exibe os comandos e as respostas e bloqueia o envio de dados do host enquanto o modo AT está ativo.

Comandos implementados no HC-05/HC-06: `AT`, `AT+NAME`, `AT+PSWD`/`AT+PIN`, `AT+UART`, `AT+BAUD`, `AT+ROLE`, `AT+ADDR`, `AT+VERSION`, `AT+STATE`, `AT+CLASS`, `AT+IAC`, `AT+ORGL`, `AT+RESET`. No HM-10: `AT`, `AT+NAME`, `AT+ADDR`, `AT+BAUD`, `AT+NOTI`, `AT+CHAR`, `AT+SERV`, `AT+RESET`, `AT+RENEW`. Comandos fora da lista devolvem `ERROR`.

### BLE no HM-10

O HM-10 anuncia o serviço **FFE0** e a característica **FFE1**. As notificações são entregues em blocos de até **20 bytes** (sem negociação de MTU). O painel mostra o chunking real: 20 + 20 + 5, por exemplo.

### Limites do Bluetooth

- Não há rádio, emparelhamento com o SO, RFCOMM real ou BLE GATT real.
- `SoftwareSerial` não é emulado; use a UART de hardware em D0/D1.
- O modo AT ignora o pino `EN/KEY` físico; a alternância é feita pelo painel.
- As UUIDs BLE são fixas em FFE0/FFE1 e o MTU é 20 bytes.
- Um host por módulo por vez.

---

## Laboratório USB/HID

O laboratório `/usb` é separado da bancada elétrica. Ele demonstra como um dispositivo HID malicioso conversa com um host — sem tocar no seu sistema operacional.

| Recurso | Implementação |
| --- | --- |
| Dispositivos | USB Rubber Ducky, O.MG Cable, Bash Bunny, Digispark ATtiny85 e USB Killer (modelo). |
| Payload | Parser DuckyScript 1.0: `STRING`, `STRINGLN`, `DELAY`, `DEFAULT_DELAY`, `REPEAT`, teclas especiais e combos. |
| Relatórios | Relatórios HID de 8 bytes (modificador + até 6 teclas), com keydown/keyup. |
| Host | Host de desktop simulado no navegador, com Bloco de Notas, terminal e indicador HID. |
| Keylogger | Buffer do O.MG, captura de teclas e visualização. |
| USB Killer | Modelo de potência e descarga capacitiva; **não** há tensão real. |

O host é uma simulação no navegador: **nenhuma tecla ou comando atinge o sistema operacional**. Essa é uma decisão de segurança do projeto, não uma limitação escondida.

---

## Catálogo: 89 peças, suporte declarado

| Categoria | Exemplos |
| --- | --- |
| Placas (20) | Arduino Uno R3, Nano, Mega, Leonardo, ESP32, ESP8266, STM32, Raspberry Pi Pico, micro:bit… |
| Eletrônica básica | Resistores, capacitores, diodos, transistores, MOSFETs, chaves, potenciômetro. |
| Iluminação | LED 5 mm, LED RGB, matriz de LED, tiras. |
| Displays | 7 segmentos, LCD 1602/2004, OLED, TFT. |
| Sensores | PIR, chama, solo, LDR, DHT11/22, BME280, BMP280, MQ-2, ultrassônico, acelerômetro/giroscópio. |
| Entrada | Botão, joystick, teclado 4×4, encoder, chaves. |
| Atuação | Relé, servo, motor DC, motor de passo, buzzers. |
| Comunicação | HC-05, HC-06, HM-10, nRF24L01, RC522, NEO-6M, LoRa. |
| Alimentação | Fontes, módulos de potência, baterias. |

**89 peças = 69 componentes + 20 placas.** Apenas **Uno R3** e **Nano** têm compilação e runtime integrados nesta versão; as demais placas são catálogo honesto. O catálogo marca o nível de suporte por peça.

---

## Projetos de exemplo

| Arquivo | O que demonstra | Como abrir |
| --- | --- | --- |
| [`examples/bluetooth-hc05.voltix`](examples/bluetooth-hc05.voltix) | HC-05 no UART, `STATUS`/`LED ON`/`LED OFF`, painel Bluetooth, PIN e contadores. | Dashboard → **Importar .voltix** |
| [`examples/vitrine-dispositivos.voltix`](examples/vitrine-dispositivos.voltix) | LED RGB, 7 segmentos, semáforo, relé, PIR, chama, solo, joystick, teclado, encoder, motor e buzzers. | Dashboard → **Importar .voltix** |
| [`examples/entradas-motor.voltix`](examples/entradas-motor.voltix) | Teclado 4×4, encoder EC11, motor 28BYJ-48, buzzer e LED de status. | Dashboard → **Importar .voltix** |

A importação sempre cria um **novo projeto**; nenhum exemplo sobrescreve o seu. O formato `.voltix` é validado por schema, versão e limites antes de entrar no banco.

### Demo Bluetooth em 60 segundos

1. Importe `examples/bluetooth-hc05.voltix`.
2. Clique em **Compilar** — a simulação inicia automaticamente com o HEX produzido.
3. Abra a aba **Bluetooth** no painel inferior.
4. Confira `VCC/GND`, `TXD→D0`, `RXD→D1` e `9600 ✓`.
5. Clique em **Parear e conectar** (PIN `1234`).
6. Envie `STATUS` → resposta `LED=0`.
7. Envie `LED ON` → resposta `LED ligado`.
8. Envie `STATUS` → resposta `LED=1`.

O firmware realmente muda o pino 13; o estado pode ser acompanhado no analisador lógico e nas respostas seriais. O teste não é uma resposta decorada: o segundo `STATUS` só devolve `LED=1` porque o ATmega manteve o pino em HIGH.

---

## Começando em 5 minutos

### Requisitos

| Item | Versão / observação |
| --- | --- |
| Linux x86-64 | Testado em Ubuntu 24.04. |
| Node.js | ≥ 22 (testado em 26.14); `node:sqlite` é nativo. |
| npm | ≥ 10. |
| `arduino-cli` | 1.6.0 em `.tools/arduino-cli` ou em `ARDUINO_CLI_PATH`. |
| Núcleo AVR | `arduino:avr@1.8.8` em `~/.arduino15` (ou `ARDUINO_DIRECTORIES_DATA`). |
| `bubblewrap` | Opcional, recomendado (`/usr/bin/bwrap`). |
| Rede | Necessária apenas para instalar dependências e o núcleo AVR. |

### Instalação

```bash
# 1. Clonar e instalar as dependências
git clone https://github.com/pbellato2-lgtm/voltix.git
cd voltix
npm install

# 2. Toolchain Arduino (uma vez; ~60 MB, fora do git)
mkdir -p .tools
curl -fsSL https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Linux_64bit.tar.gz \
  | tar -xz -C .tools arduino-cli
chmod +x .tools/arduino-cli
.tools/arduino-cli core update-index
.tools/arduino-cli core install arduino:avr@1.8.8

# 3. Rodar
npm run dev
# web:    http://localhost:5173
# server: http://127.0.0.1:8787
```

Abra `http://localhost:5173`. **Não há login nem cadastro**: o perfil `local-bench` é criado no primeiro boot.

> Se o relógio do sistema estiver adiantado, o índice de bibliotecas pode falhar na verificação de assinatura. Sketches que usam apenas o núcleo AVR continuam compilando; bibliotecas externas não são instaladas automaticamente. Veja [docs/INSTALACAO.md](docs/INSTALACAO.md).

### Build de produção

```bash
npm run build
NODE_ENV=production VOLTIX_DATA_DIR=./data PORT=8787 npm start
```

O servidor serve a SPA compilada (`apps/web/dist`) e a API na mesma porta. Por padrão escuta em **127.0.0.1**; não exponha a porta sem um proxy com autenticação, porque **esta build não tem login**.

---

## Testes e verificação

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Testes automatizados | `npm test` | **59/59** em 4 arquivos (core 19, sim 20, server 10, web 10). |
| Tipos | `npm run typecheck` | Limpo nos 4 workspaces. |
| Build | `npm run build` | **Sucesso** em 11,16 s (última medição). |
| Smoke de produção | `npm start` + `curl` | `/`, `/usb`, `/settings` em 200; catálogo com 89 peças; perfil `local-bench`. |
| E2E Bluetooth + cena | Playwright | Compilação, pareamento, `STATUS`/`LED ON`, contadores, modo AT, arraste e snap persistidos. |
| Console do navegador | Playwright | Sem erros nas rotas exercitadas. |

O detalhamento com evidências (projeto usado, respostas, contadores, tempos e riscos residuais) está em [TEST-REPORT.md](TEST-REPORT.md).

### O que os testes cobrem

- **core (19):** catálogo, pinagens, netlist, regras elétricas, serialização e templates.
- **sim (20):** Intel HEX, solver DC, runtime AVR, dispositivos e 5 testes da ponte Bluetooth com fixtures reais (`bt-echo.hex`, `bt-at.hex`).
- **server (10):** projetos, versão/409, importação/exportação, compilação real (quando o toolchain existe) e limites.
- **web (10):** parser DuckyScript, relatórios HID, host USB e utilitários.

```bash
npm test
npm run typecheck
npm run build
```

---

## Estrutura do repositório

```
packages/core/     domínio: tipos, catálogo, pinagens, netlist, regras, serialização, templates
packages/sim/      Intel HEX, solver MNA DC, runtime AVR, modelos comportamentais, ponte Bluetooth
apps/server/       perfil local, projetos, compilação isolada, hub WebSocket, SQLite, API
apps/web/          SPA: dashboard, catálogo, guias, laboratório 3D, laboratório USB/HID, editor, painéis
docs/              arquitetura, modelo elétrico, instalação, limitações
docs/media/        capturas e GIF usados neste README
examples/          projetos .voltix prontos para importar
TEST-REPORT.md     relatório honesto da última verificação
.tools/            arduino-cli local (ignorado pelo git)
data/              SQLite e artefatos (ignorado pelo git)
```

---

## Scripts

| Comando | Efeito |
| --- | --- |
| `npm run dev` | Servidor (`tsx watch`) + Vite em paralelo. |
| `npm run build` | Compila core → sim → server → web. |
| `npm start` | Servidor de produção (serve `apps/web/dist`). |
| `npm test` | Vitest: core, sim, servidor e parser/host USB (**59 testes**). |
| `npm run typecheck` | `tsc --noEmit` em todos os workspaces. |
| `npm run db:migrate` | Aplica migrações pendentes e encerra. |

### Configuração

Variáveis principais: `PORT`, `HOST`, `VOLTIX_DATA_DIR`, `VOLTIX_DB_PATH`, `VOLTIX_ARTIFACTS_DIR`, `VOLTIX_WEB_DIST`, `VOLTIX_COMPILE_TIMEOUT_MS`, `ARDUINO_CLI_PATH`, `ARDUINO_DIRECTORIES_DATA`, `BWRAP_PATH`. A tabela completa está em [docs/INSTALACAO.md](docs/INSTALACAO.md).

---

## Bancada local e sem login

O VOLTIX é uma **bancada de usuário único**. Não há contas, login, senha, cookie de sessão ou CSRF: todo request pertence ao perfil local `local-bench`, criado automaticamente no SQLite. Projetos de instalações antigas são adotados por esse perfil na primeira abertura.

- O servidor escuta em **127.0.0.1** por padrão. Como não há autenticação, não exponha a porta diretamente na rede; use um proxy com controle de acesso e TLS se quiser acesso remoto.
- Toda escrita de projeto valida o schema zod e a versão (`409 VERSION_CONFLICT`).
- A importação `.voltix` valida formato/versão, limites de tamanho, pinos e componentes desconhecidos, caminhos de firmware e protótipos; o arquivo importado sempre vira um projeto novo.
- A compilação roda em `bwrap --unshare-all` com sistema somente leitura, `HOME`/`TMPDIR` temporários, sem rede e acesso restrito ao esboço; timeout de 75 s. Sem `bwrap`, cai para processo local com timeout — e a UI informa isso.
- O WebSocket de simulação aceita apenas a placa com runtime integrado; não há checagem de dono porque só existe um perfil local.
- O link `/p/:id` é uma visualização de leitura. Publicar não protege o projeto: quem tem acesso ao servidor pode abrir o laboratório normalmente. **Não use este build como serviço multiusuário.**

---

## Limitações honestas

| Limitação | Efeito |
| --- | --- |
| **Somente Linux x86-64** | O toolchain e o sandbox foram verificados nesse alvo; Windows/macOS exigem adaptação. |
| **Duas placas integradas** | Uno R3 e Nano compilam e executam; as outras 18 placas são catálogo. |
| **Modelos comportamentais parciais** | LCD/OLED/TFT, matriz, DHT, BME280, MQ-2, nRF24, RC522, NEO-6M e LoRa não têm runtime. |
| **Solver DC** | Sem transitórios, capacitância, indutância ou análise AC. |
| **Bibliotecas externas** | O fluxo não instala bibliotecas; o índice pode estar expirado e a instalação automática está desativada. |
| **Bluetooth é bridge UART** | Sem rádio real, emparelhamento com o SO, RFCOMM ou GATT real; `SoftwareSerial` não é emulado. |
| **BLE fixo** | Serviço FFE0 / característica FFE1 e notificações de 20 bytes. |
| **USB/HID simulado** | Nenhum comando atinge o sistema operacional; o USB Killer é modelo. |
| **Sem autenticação** | Bancada local de usuário único; não é um serviço multiusuário. |
| **Teclado 3D** | Não cria fios nem orbita; a fiação é feita com mouse ou inspetor. |

O detalhamento completo, com causa e impacto de cada item, está em [docs/LIMITACOES.md](docs/LIMITACOES.md).

---

## Documentação

- [Arquitetura](docs/ARQUITETURA.md)
- [Modelo elétrico e regras](docs/MODELO-ELETRICO.md)
- [Instalação, configuração e operação](docs/INSTALACAO.md)
- [Limitações conhecidas](docs/LIMITACOES.md)
- [Relatório de testes](TEST-REPORT.md)
- [Atribuições e licenças de terceiros](ATTRIBUTION.md)
- [Como contribuir](CONTRIBUTING.md)

---

<details>
<summary><strong>English quick overview</strong></summary>

**VOLTIX** is an open-source (MIT), local-first electronics bench that runs in the browser. You build a circuit on a 3D bench, write an Arduino sketch, compile it with a real `arduino-cli`/`avr-gcc` toolchain inside a sandbox, and execute the resulting Intel HEX on an emulated ATmega328P (`avr8js`). The LED, serial output, oscilloscope traces, Bluetooth bytes, and USB/HID reports all come from the firmware and the electrical solver — not from scripted animations.

Highlights: 89 catalog pieces (69 components + 20 boards), integrated compile/run support for Uno R3 and Nano, a DC MNA solver with netlist rules, HC-05/HC-06/HM-10 as a real UART bridge with PIN/baud/wiring validation, AT-module behavior, BLE notifications in 20-byte chunks, a DuckyScript → HID lab, local SQLite persistence without login, `.voltix` import/export, 59 automated tests, and a documented list of limitations. The project was built for the **Code Nexus** competition.

```bash
npm install
npm run dev   # http://localhost:5173
```

The Arduino toolchain and AVR core are a one-time install; see [docs/INSTALACAO.md](docs/INSTALACAO.md). The interface and documentation are in Brazilian Portuguese.

</details>

---

## Licença e créditos

Código próprio sob **MIT** — veja [LICENSE](LICENSE). Dependências e o núcleo AVR mantêm suas licenças originais; consulte [ATTRIBUTION.md](ATTRIBUTION.md).

O VOLTIX fica em pé sobre ombros abertos: `avr8js` (emulação AVR), `arduino-cli`/`avr-gcc` (toolchain), React, Three.js, react-three-fiber, Monaco, Fastify, Zod, Zustand e as fontes Inter e JetBrains Mono. Obrigado a todas as comunidades que mantêm esses projetos.

---

<div align="center">

**VOLTIX** — porque eletrônica se aprende mexendo, não assistindo.

Se este projeto te ajudar a aprender, dê uma estrela no repositório e abra uma issue com o que você quer ver na próxima versão.

</div>
