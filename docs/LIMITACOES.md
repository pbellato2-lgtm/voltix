# Limitações conhecidas

Este é o documento que evita expectativa errada. Tudo abaixo foi observado no código e nos testes, não é uma lista genérica de “melhorias futuras”.

---

## 1. Compilação

| Limitação | Impacto | Situação |
| --- | --- | --- |
| Só **Arduino Uno R3** e **Nano** compilam | As outras 18 placas do catálogo não geram HEX | `supportTier: integrated` + `support.compile: true` apenas para essas duas |
| Só **bibliotecas do núcleo AVR** | Sketches com `Adafruit_*`, `DHT`, `RTClib`, etc. falham | Índice de bibliotecas ausente/expirado neste ambiente; `firmware.libraries` não instala nada |
| Sem upload para placa física | Não há gravação em hardware real | Fora do escopo do MVP; o HEX pode ser baixado |
| Sem compilação no navegador | Compilar depende do servidor | Decisão de arquitetura: `avr-gcc` não roda no browser |
| Timeout de 75 s | Sketches gigantes ou máquina lenta podem estourar | `VOLTIX_COMPILE_TIMEOUT_MS` |
| Sem cache de compilação | Cada clique recompila | Custo atual: ~0,5 s por build simples |
| Fallback sem `bwrap` | Sem isolamento de filesystem/rede | Só ocorre se `bwrap` não existir; a UI informa o modo usado |

O campo `firmware.libraries` existe no schema, mas **não é usado para instalar dependências**. Ele é preservado na exportação para interoperabilidade futura.

---

## 2. Simulação

| Limitação | Detalhe |
| --- | --- |
| Um MCU | Apenas ATmega328P @ 16 MHz (Uno/Nano). Sem ESP32, ARM, RISC-V. |
| Uma placa ativa por projeto | `boardInstanceId` define a placa; outras instâncias de placa não têm runtime próprio. |
| Sem dispositivos I²C/SPI | `Wire` e `SPI` compilam, mas não há sensores, displays ou memórias nesses barramentos. O TWI é um stub de periférico. |
| Sem EEPROM persistente | `EEPROM.read/write` não é emulado com armazenamento entre execuções. |
| Sem watchdog/sleep | Modos de economia e WDT não são modelados de forma confiável. |
| ADC ideal | Referência fixa em VCC, sem ruído, sem tempo de aquisição, sem multiplexação real. |
| Serial sem erros de quadro | Baud é respeitado, mas não há framing error/parity/overrun. |
| PWM no pino, não duty | O runtime produz bordas reais; o solver amostra o nível instantâneo a cada tick. PWM rápido cintila e não representa o duty cycle médio. |
| Botão sem bouncing | A transição é limpa; debounce é responsabilidade do firmware. |
| LCD, OLED, TFT, matriz e DHT/MQ-2 | **Sem modelo comportamental.** Não exibem texto, não medem grandeza física e não participam do runtime. Marcados como `simulationModel: "none"`. |
| Servo e HC-SR04 simplificados | Servo lê largura de pulso; HC-SR04 usa distância configurável, sem eco físico/atenuação. |
| PIR sem aquecimento | O HC-SR501 real precisa de ~1 min de aquecimento e tem histerese; o modelo responde imediatamente e usa retenção fixa configurável. |
| Teclado 4×4 com uma tecla | A matriz fecha linha e coluna da tecla ativa; duas teclas simultâneas não são suportadas. |
| Scan do teclado exige estabilização | O solver elétrico é resolvido em passos de ~1 ms. Um scan que baixa a linha e lê as colunas no mesmo instante vê o estado do passo anterior; use `delay(1)` depois de selecionar a linha, como no projeto de exemplo. |
| Encoder e motor de passo | A quadratura do encoder é gerada pelo inspetor; o motor acumula ângulo pela sequência observada em IN1–IN4, sem inércia, torque ou passo perdido. |
| Bluetooth é bridge UART | HC-05/HC-06/HM-10 conversam pelo UART de hardware em D0/D1. Não há rádio, emparelhamento com o SO, descoberta de serviços, `SoftwareSerial`/`AltSoftSerial` nem múltiplos hosts simultâneos. |
| AT parcial | O módulo responde ao subconjunto implementado (`AT`, `AT+NAME`, `AT+PSWD`/`AT+PIN`, `AT+UART`, `AT+BAUD`, `AT+ROLE`, `AT+ADDR`, `AT+VERSION`, `AT+STATE`, `AT+CLASS`, `AT+IAC`, `AT+ORGL`, `AT+RESET`; no HM-10: `AT`, `AT+NAME`, `AT+ADDR`, `AT+BAUD`, `AT+NOTI`, `AT+CHAR`, `AT+SERV`, `AT+RESET`, `AT+RENEW`). Comandos fora da lista devolvem `ERROR`. |
| Modo AT ignora o pino EN/KEY | O painel alterna o modo diretamente, em vez de exigir `EN/KEY` alto no boot como no HC-05 real. O pino existe no modelo elétrico, mas não condiciona o modo. |
| BLE fixo em FFE0/FFE1 | O HM-10 não anuncia outros serviços, não negocia MTU e as notificações são fatiadas em 20 bytes. O host é o painel, não um stack BLE real. |
| Log Bluetooth é texto | O UART transporta bytes, mas o painel decodifica em UTF-8 para exibir; payloads binários podem aparecer com caracteres de substituição. Os contadores TX/RX continuam em bytes. |
| PIN e pareamento modelados | O PIN é comparado com a propriedade do módulo; não há criptografia, bonding, troca de chaves nem recusa por tentativas repetidas. |
| Áudio só de buzzer | WebAudio sintetiza o tom do buzzer após um gesto do usuário; não há samples, música ou volume por componente. |
| Velocidade máxima 8× | Acima disso o navegador e o servidor perdem tempo real. |
| Sessão de simulação ociosa encerrada | 30 minutos sem interação; reconecte/execute novamente. |

---

## 3. Modelo elétrico

| Limitação | Detalhe |
| --- | --- |
| Somente DC | Sem transitório, AC, capacitância, indutância ou resposta em frequência. |
| Componentes não lineares limitados | Apenas LEDs têm modelo de diodo. Transistores, MOSFETs e diodos comuns não são resolvidos. Relé, teclado, encoder e sensores têm modelos próprios. |
| Fios ideais | Resistência zero; sem queda de tensão, indutância ou aquecimento de fio. |
| Trilhos da protoboard em grupos de 25 | Conservador por segurança; pode exigir fios extras onde a protoboard real conduziria. |
| Sem limite de corrente do pino do MCU | O solver calcula tensões; não “queima” o ATmega. O overcurrent é sinalizado no LED/resistor. |
| Curto não interrompe o firmware | O solver reporta erro no console e segue; as tensões ficam inválidas. Não há proteção eletrônica. |
| Sem análise térmica | Potência do resistor é comparada ao nominal, sem temperatura. |
| Sem bateria/regulador realistas | Fontes são ideais; não há descarga, ripple ou eficiência. |
| Regras são heurísticas topológicas | `suspect` não é prova de erro; `VOLTAGE_EXCEEDED` usa tensão nominal da net. |
| Sem ERC completo | Só as regras listadas em [MODELO-ELETRICO.md](MODELO-ELETRICO.md#4-severidades). |

---

## 4. Bancada 3D

- Geometria **procedural aproximada**, não CAD mecânico. Dimensões em mm são documentadas, mas tolerâncias e detalhes de encapsulamento são simplificados.
- Sem física: peças atravessam outras, fios são curvas e não têm roteamento físico.
- Sem colisão, gravidade ou snap entre peças (o snap de grade é configurável em 1,27/2,54/5,08 mm ou livre).
- A placa e a protoboard podem ser arrastadas, mas **movem sozinhas**: as peças e os fios ligados não acompanham o conjunto. Fios esticam até o novo ponto.
- Sem gestos multitoque dedicados; em telas pequenas a cena 3D fica comprimida, embora os painéis colapsem.
- LCD/OLED/TFT/matriz não exibem conteúdo; buzzers têm animação e áudio sintetizado limitado.
- O tema claro/escuro afeta a cena, mas a iluminação é fixa (sem sombras dinâmicas realistas).
- O teclado cobre atalhos de câmera e nudge da peça selecionada (`0`, `T`, `F`, `R`, setas, Shift+setas), mas **não permite criar fios nem orbitar**: isso continua exigindo mouse/ponteiro. A estrutura da página usa foco visível, rótulos ARIA, `aria-live` nos toasts e respeita `prefers-reduced-motion`.

---

## 5. Produto e escopo local

| Limitação | Detalhe |
| --- | --- |
| **Usuário único** | Não há contas, login, permissões nem multiusuário. Todo projeto pertence ao perfil local `local-bench`. |
| Interface apenas em PT-BR | `locale` existe no perfil, sem framework de i18n. |
| Sem colaboração em tempo real | Tabelas `project_collaborators` e `project_likes` são legadas; não há convite, edição simultânea nem curtidas na UI. Conflitos entre abas são resolvidos por versão. |
| Sem painel administrativo | O campo `role` existe por compatibilidade, sem telas de moderação. |
| `unlisted` sem controle na UI | A API aceita, mas a interface expõe apenas privado/público. |
| Rascunho/arquivado parcial | Filtros existem; o fluxo de status não é completo na UI. |
| Sem notificações | Nenhum sistema de avisos além de toasts locais. |
| Exportação não inclui histórico | Apenas o documento atual. |
| Layout não sincroniza entre dispositivos | Preferências de abas/velocidade são locais até salvar explicitamente. |

---

## 6. Laboratório USB

| Limitação | Detalhe |
| --- | --- |
| Host simulado | O desktop, o Prompt de Comando, o Bloco de Notas e o diálogo Executar existem só na página. Nenhum comando ou tecla atinge o sistema operacional. |
| Sem rede real | `curl`, `wget`, `iwr` e PowerShell são registrados e bloqueados; não há requisição, DNS ou download. |
| VID/PID ilustrativos | Os identificadores são plausíveis, mas dispositivos reais podem se apresentar de outra forma. |
| DuckyScript 1.0 parcial | Sem `MOUSE_*`, sem Unicode fora do layout US, sem variáveis ou condicionais de DuckyScript 2.0. |
| Um dispositivo por vez | O laboratório enumera um dispositivo, com um host e um log; não há hub USB, múltiplos endpoints ou conflito de drivers. |
| Bash Bunny simplificado | O switch tem dois modos (HID e armazenamento); o volume é uma listagem simulada de `payload.txt`, `loot/` e `tools/`. |
| O.MG simulado | Gatilho Wi-Fi e keylogger são botões/estado locais; não há rádio, painel remoto ou exfiltração real. |
| USB Killer é modelo | Só estado elétrico (carga de ~3 s e falha de porta); não há tensão, hardware nem instruções de construção. |
| Buffer em memória | Scripts ficam em `localStorage`; relatórios, keylog e eventos vivem na memória da aba e somem ao recarregar. |

---

## 7. Operação e segurança

- **Não há autenticação.** O servidor escuta em `127.0.0.1` por padrão; qualquer pessoa com acesso à porta controla a bancada. Para acesso remoto, use um proxy com autenticação e TLS.
- **Rate limit em memória**: reinicia com o processo e não é compartilhado entre réplicas.
- **Sem CSP/HSTS/Helmet**: headers de segurança devem ser configurados no proxy reverso.
- **Sem auditoria de acesso**: não há log persistente de quem abriu ou alterou um projeto.
- **SQLite**: uma instância; não há replicação nem escala horizontal.
- **Sem TLS no servidor**: rode atrás de proxy com HTTPS se houver acesso remoto.
- **Sem antivírus no import**: o formato é JSON validado; não há anexos binários.
- **Link de leitura não é controle de acesso**: quem alcança o servidor pode abrir `/lab/:id`. Publicar serve para compartilhar uma visão somente leitura, não para esconder o projeto.
- **Sem backup automático**: banco e artefatos são responsabilidade da operação.
- **Artefatos antigos não são limpos**: HEX acumulam em `data/artifacts`.

---

## 8. Testes e qualidade

- A suíte automatizada tem **59 testes** (domínio, simulação, servidor e parser/host USB) e cobre os caminhos críticos, mas **não mede cobertura**.
- **Não há suíte E2E de navegador commitada**. Os fluxos de UI foram verificados com Playwright de forma manual/scriptada durante o desenvolvimento; veja [TEST-REPORT.md](../TEST-REPORT.md).
- Testado apenas em **Linux x86-64**. macOS/Windows não foram validados (o sandbox e o caminho do arduino-cli mudam).
- Sem testes de carga, acessibilidade automatizada (axe) ou compatibilidade entre navegadores além de Chromium.
- A compilação real depende do ambiente; CI sem toolchain falhará nos testes de servidor de propósito.

---

## 9. Coisas que parecem bug, mas são decisão

| Comportamento | Por quê |
| --- | --- |
| Compilar uma placa de catálogo é recusado | Não há toolchain/runtime verificados para ela. |
| O LED não acende com um fio só | Falta caminho de corrente; o solver precisa de fonte e retorno. |
| O botão não faz nada sem `pinMode(INPUT_PULLUP)` | Sem pull-up externo, a entrada flutua. |
| O monitor serial fica vazio antes de compilar | Não há firmware para executar. |
| Alterar o circuito depois de compilar marca “desatualizado” | A execução usa o HEX antigo; compile novamente. |
| Undo depois de salvar não gera conflito | As pilhas são rebasadas para a versão do servidor. |
| O relatório mostra 0 V em net flutuante | Sem referência/fonte, a tensão é indefinida. |
| LCD/OLED/TFT não reagem | Sem modelo comportamental declarado. |

Se algo nesta lista mudar, atualize este arquivo **e** os testes correspondentes. A documentação não deve prometer mais do que o código entrega.
