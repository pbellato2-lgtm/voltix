# Modelo elétrico, netlist e regras

Este documento descreve o que o VOLTIX **calcula de verdade**, como calcula e onde o modelo termina. A regra editorial é simples: se o simulador não modela, a documentação e a UI dizem isso.

---

## 1. Placas e pinagem

Placas com perfil elétrico e runtime integrado:

| Placa | MCU | Clock | FQBN | Pinos mapeados |
| --- | --- | --- | --- | --- |
| Arduino Uno R3 | ATmega328P | 16 MHz | `arduino:avr:uno` | D0–D13, A0–A5, 5V, 3V3, VIN, GND, IOREF, AREF |
| Arduino Nano (v3) | ATmega328P | 16 MHz | `arduino:avr:nano` | D0–D13, A0–A7, 5V, VIN, GND, 3V3 (quando presente) |

O mapeamento usa porta e bit reais do AVR:

| Pino Arduino | Porta AVR | Observação |
| --- | --- | --- |
| D0 / D1 | PD0 / PD1 | USART RX/TX |
| D2 / D3 | PD2 / PD3 | INT0 / INT1; D3 = PWM (Timer2B) |
| D4–D7 | PD4–PD7 | D5/D6 = PWM (Timer0B/A) |
| D8–D13 | PB0–PB5 | D9/D10 = PWM (Timer1A/B); D11 = PWM (Timer2A) |
| A0–A5 (Uno) | PC0–PC5 | ADC0–ADC5 |
| A6/A7 (Nano) | — | Somente entrada analógica no package; não mapeados como digitais |

Pinos de alimentação e ground são nós de tensão fixa quando a placa está energizada. O ground da placa é a referência 0 V do solver.

> A pinagem foi conferida contra a pinagem oficial do Arduino/ATmega328P. Se você alterar uma definição de placa, o teste `component definitions for every catalog entry pin` e os testes de netlist precisam continuar passando.

As outras **18 placas do catálogo** (Mega, Leonardo, R4 WiFi, ESP32 etc.) têm ficha, dimensões e pinos para documentação, mas `supportTier: "cataloged"` e `support.compile/execute: false`. Elas não compilam nem simulam.

---

## 2. Protoboard 830

O modelo tem **830 furos**:

- 63 colunas × 10 furos (5 acima e 5 abaixo do canal central).
- 4 trilhos (2 superiores, 2 inferiores) × 50 furos.

Conectividade:

- Os 5 furos de uma meia-coluna são o mesmo nó.
- O canal central **não** conecta as metades.
- Cada trilho é dividido em **dois grupos de 25 furos**, não em 50. É uma escolha conservadora: em protoboards reais há emendas internas que variam por fabricante. O VOLTIX não afirma continuidade onde não pode garantir.

O teste `connects five holes per column half and splits rails into 25` fixa esse contrato.

---

## 3. Netlist

1. Todo pino de toda instância vira um nó `instanceId:pinId`.
2. A conectividade interna do componente é aplicada (protoboard, pares do botão, fileiras do display etc.).
3. Cada fio faz a união dos dois pinos.
4. O resultado é um conjunto determinístico de nets, independente da ordem das instâncias (testado).
5. Fios inválidos, duplicados ou ligados a pinos inexistentes geram problemas de severidade `error`.

A netlist é a única fonte de verdade para regras elétricas, solver, osciloscópio e inspetor. O 3D não recalcula conexões: ele desenha o que o domínio produziu.

---

## 4. Severidades

| Severidade | Significado | Exemplo |
| --- | --- | --- |
| `error` | O circuito está errado e pode danificar componentes ou impedir o funcionamento | Curto 5V–GND, LED sem resistor, LED invertido, pino inexistente |
| `warning` | Funciona, mas foge do uso recomendado | Tensão acima do limite do pino, pinos de I/O interligados, duas fontes no mesmo nó |
| `suspect` | A topologia sugere um problema que o solver não consegue confirmar | LED conectado entre dois nós sem resistor visível e sem fonte definida |
| `info` | Estado incompleto, sem julgamento elétrico | Componente sem conexões, LED com um terminal solto |

### Regras implementadas

| Código | Severidade | Condição |
| --- | --- | --- |
| `WIRE_INVALID` / `WIRE_DUPLICATE` | error | Fio para pino inexistente ou repetido |
| `NO_BOARD` | error | Projeto sem placa principal |
| `BOARD_NOT_SIMULATED` | warning | Placa sem perfil elétrico |
| `POWER_SHORT` | error | Alimentação e GND no mesmo nó |
| `MULTIPLE_SOURCES` | error/warning | Fontes distintas no mesmo nó (error se tensões diferentes) |
| `BOARD_IO_TIED` | warning | Dois pinos de I/O do MCU no mesmo nó |
| `LED_NO_RESISTOR` | error | LED entre pino/5V e GND sem resistor |
| `LED_REVERSED` | error | Ânodo no lado de GND e cátodo no lado energizado |
| `LED_NO_SERIES_RESISTOR` | suspect | LED entre dois nós conectados sem resistor e sem fonte definida |
| `LED_UNCONNECTED` | info | Um terminal do LED solto |
| `BUTTON_SHORT` | error | Botão entre alimentação e GND |
| `VOLTAGE_EXCEEDED` | warning | Tensão nominal da net acima do `voltageMax` do pino |
| `COMPONENT_UNCONNECTED` | info | Nenhum pino conectado |
| `RESISTOR_ZERO` | error | Resistor configurado com 0 Ω |
| `NO_GROUND_REFERENCE` | warning | Circuito sem referência de GND |

As regras são **advisórias**: não impedem compilar nem executar. Um curto é reportado pelo solver em tempo de execução e as tensões deixam de ser confiáveis; o firmware continua rodando para que você possa diagnosticar. A UI deixa isso claro no painel de problemas e no console.

---

## 5. Solver DC

Modelo: análise nodal modificada (MNA) com iteração para o diodo.

- Resistores: condutância linear `G = 1/R`.
- LEDs: um diodo por canal, com tensão de joelho `Vf` e resistência série interna; itera até 12 passos. RGB usa Vf 2,0 V (R), 2,1 V (G) e 3,0 V (B); 7 segmentos e semáforo usam 2,0–2,1 V por canal.
- Botão, teclado 4×4, encoder e botão do joystick: chaves ideais.
- Potenciômetro e eixos do joystick: dois resistores `R·pos` e `R·(1−pos)` em torno do cursor.
- LDR: curva aproximada do GL5528 (`≈15 kΩ a 10 lux`, `≈1,5 kΩ a 1.000 lux`).
- Relé: `IN` é entrada de alta impedância; quando energizado, fecha COM–NO e abre COM–NC como chave ideal.
- PIR, chama e solo: fontes de tensão de saída do módulo, válidas apenas com VCC e GND no circuito. PIR usa `motionActive` com retenção; chama e solo geram AO proporcional e DO pelo limiar.
- Fontes: 5V, 3V3 e VIN da placa, além de PSU/baterias do catálogo, como nós de tensão fixa.
- Pull-up interno: resistência de aproximadamente 35 kΩ para VCC.
- Sem referência de GND, o solver não fecha o sistema e reporta erro.

Saídas do solver por passo:

- Tensão de cada net;
- corrente/tensão/overcurrent de cada canal de LED e de cada resistor;
- estado do relé (energizado ou não);
- erros e componentes não suportados.

### Limitações do solver

- **Somente DC.** Não há transitório, AC, capacitância, indutância ou resposta em frequência.
- Capacitores, indutores, transistores, MOSFETs, diodos comuns e módulos sem modelo entram na netlist e nas regras, mas **não** no solver. O console emite aviso quando o circuito contém algo não modelado.
- O relé é uma chave ideal: sem bounce, tempo de comutação, arco, isolação ou limite de contato.
- Buzzer, motor de passo e servo não são cargas elétricas mensuráveis neste modelo; o comportamento vem do runtime.
- Nós flutuantes retornam tensão nula/indefinida.
- Não há análise térmica; a potência do resistor é comparada nominalmente com a potência máxima.
- Curto é detectado como conflito de fontes/erro de solver, não como corrente infinita.

---

## 6. Runtime AVR

O runtime usa `avr8js` com:

- CPU ATmega328P @ 16 MHz, ciclo a ciclo;
- Portas B, C e D com interrupção de mudança de pino;
- Timer0, Timer1 e Timer2 (incluindo saída PWM nos pinos OC quando o firmware usa `analogWrite`);
- USART0 (TX/RX, baud configurável) — inclusive como bridge dos módulos Bluetooth em D0/D1;
- ADC de 10 bits nos canais expostos pela placa (Uno: A0–A5; Nano: A0–A7);
- TWI (`Wire`) no nível do periférico — não há dispositivos I2C modelados.

A cada passo elétrico (a cada tick do servidor), o runtime:

1. Lê o estado dos pinos digitais do AVR.
2. Resolve o circuito DC com as fontes e pull-ups.
3. Converte tensões dos nós em níveis lógicos para pinos de entrada.
4. Atualiza ADC, canais de LED, resistores, relé e estados de componentes.
5. Expira a retenção do PIR e atualiza o motor de passo a partir das transições reais.
6. Roteia bytes entre a UART e o host Bluetooth conectado.
7. Emite eventos para a UI.

### Modelos comportamentais (19)

| Componente | Comportamento |
| --- | --- |
| LED 5 mm | Brilho suavizado pela corrente calculada; overcurrent |
| LED RGB | Três diodos independentes com Vf por cor; mistura aditiva no 3D e no inspetor |
| Display 7 segmentos | Oito diodos (a–g + DP) com cátodo comum; decodifica os segmentos pela tensão real |
| Semáforo 3 LEDs | Três canais independentes com cátodo comum; brilho pela corrente |
| Resistor | Corrente e potência; flag de sobrecarga |
| Botão tátil | Liga/desliga os contatos 1/2–3/4; pressionável no 3D e no inspetor |
| Potenciômetro | Divisor resistivo conforme a posição do cursor |
| LDR | Resistência conforme iluminância configurada |
| HC-SR04 | Trigger/echo com distância configurável; eco dirigido ao nó |
| Servo SG90 | Mede a largura do pulso (500–2500 µs) e calcula o ângulo |
| Relé | `IN` acima de 2,5 V (ou abaixo, se ativo em nível baixo) energiza a bobina e comuta COM–NO/NC |
| PIR HC-SR501 | Movimento detectado mantém OUT alto pelo tempo de retenção; saída respeita a alimentação |
| Chama / solo | AO proporcional ao nível e DO pelo limiar; exigem VCC e GND |
| Joystick KY-023 | Dois divisores resistivos (X/Y) e botão que liga SW a GND |
| Teclado 4×4 | Matriz de 16 teclas; uma tecla por vez liga linha e coluna |
| Encoder EC11 | Pull-ups de 10 kΩ, quadratura A/B em quatro fases e botão em SW |
| Motor de passo 28BYJ-48 | Decodifica a sequência de meia-ponte em IN1–IN4 e acumula o ângulo |
| Buzzer ativo/passivo | Ativo liga pela tensão; passivo mede a frequência das transições e sintetiza o tom no navegador |
| HC-05 / HC-06 / HM-10 | Bridge UART: conexão, PIN/baud, modo AT, contadores TX/RX e notificações BLE de até 20 bytes |

Componentes como LCD 16×2/20×4, OLED, TFT, matriz MAX7219, DHT, MQ-2, nRF24L01, RC522, NEO-6M e LoRa continuam **visuais/elétricos apenas**: o catálogo os marca com `simulationModel: "none"` e notas explícitas.

### Ponte Bluetooth

Os módulos Bluetooth são modelos de **bridge UART**, não de rádio:

- **Fiação obrigatória:** `VCC` em 5 V (ou 3V3 no HM-10), `GND` no ground da placa, `TXD` do módulo em `D0` (RX do ATmega) e `RXD` em `D1` (TX do ATmega). Qualquer outro pino gera erro no painel e no console; `SoftwareSerial` não é emulado.
- **Baud:** comparado com `usart.baudRate` (tolerância de 2%). Se o firmware chamar `Serial.begin(9600)`, o módulo precisa estar em 9600. Um `AT+UART`/`AT+BAUD` altera o baud do módulo e a checagem é refeita a cada envio.
- **PIN:** HC-05/HC-06 exigem o PIN configurado (padrão `1234`) para conectar. HM-10 não usa PIN.
- **Modo dados:** cada byte que o firmware escreve em `Serial` vira uma entrada `host` no painel; cada envio do painel entra no `Serial.read()` como `from-host`. Se não houver host conectado, os bytes são contados como descartados — como em uma UART real sem ninguém do outro lado.
- **Modo AT:** é comportamento do módulo, não do host. Ao entrar em modo AT, o painel para de injetar dados e o módulo interpreta linhas `AT...\r\n` escritas pelo firmware, respondendo no mesmo UART. Comandos sem resposta válida devolvem `ERROR`.
- **BLE (HM-10):** serviço FFE0 / característica FFE1; notificações são fatiadas em blocos de até 20 bytes e o painel as recompõe na ordem.
- **STATE:** o pino `STATE` do HC-05/HM-10 vai a 3,3 V enquanto há host conectado, permitindo ao firmware ler o estado por entrada digital.

### PWM, brilho e amostragem

- `analogWrite` gera transições reais nos pinos OC via Timer0/1/2.
- O analisador lógico registra as transições de porta (buffer de 6.000 amostras; o excedente é descartado e reportado).
- O brilho usa uma média exponencial sobre as leituras do solver. Como o solver amostra o nível instantâneo a cada tick, PWM rápido aparece como cintilação e **não** representa o duty cycle médio — use níveis digitais para cores e brilho estáveis no laboratório.
- O osciloscópio mostra tensão por net em intervalos de 0,2 s de tempo simulado; não é um osciloscópio de bancada com trigger e banda.

---

## 7. Fontes de erro comuns

| Sintoma | Causa provável |
| --- | --- |
| LED não acende | Polaridade invertida, pino não configurado como saída, GND não comum, resistor aberto |
| Botão não responde | Contatos no lado errado (1/2 vs 3/4), pull-up ausente, firmware sem debounce |
| Serial vazio | `Serial.begin` com baud diferente do monitor, firmware não compilado/executado |
| “Solver elétrico: conflito de fontes” | 5V e 3V3 (ou outra fonte) no mesmo nó |
| Tensão `—` no inspetor | Net flutuante ou componente sem modelo elétrico |
| Bluetooth não aparece no painel | Nenhum HC-05/HC-06/HM-10 no circuito |
| “Ligação incompleta: TXD→…” | TXD do módulo fora de D0 ou RXD fora de D1 |
| “Baud incompatível” | `Serial.begin` do firmware difere do baud configurado no módulo |
| “PIN incorreto” | PIN digitado difere da propriedade `pin` do módulo |
| Compilação falha | Erro de C++ no firmware ou placa de catálogo (sem toolchain) |

Para estender o modelo, veja a seção “Onde estender” em [ARQUITETURA.md](ARQUITETURA.md).
