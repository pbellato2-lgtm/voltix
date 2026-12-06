# Arquitetura do VOLTIX

## 1. Princípio central

O VOLTIX separa **domínio elétrico**, **execução de firmware** e **apresentação**. Nenhuma regra elétrica é implementada em React, e nenhum estado de simulação vive no banco como se fosse verdade elétrica.

```
┌──────────────────────────── apps/web ────────────────────────────┐
│ React 19 · Vite · react-three-fiber · Monaco · Zustand           │
│  useLab (documento + undo + dirty)   useSimulation (WS)          │
└───────────────┬──────────────────────────────────────────────────┘
                │ HTTP /api            WebSocket /api/projects/:id/sim
┌───────────────▼──────────────── apps/server ─────────────────────┐
│ Fastify 5 · @fastify/websocket · node:sqlite · zod               │
│  profile · projects · compile · system/catalog · SimulationHub    │
└───────┬───────────────────────────────┬──────────────────────────┘
        │                               │
┌───────▼─────────┐             ┌───────▼──────────┐
│ @voltix/core    │             │ @voltix/sim      │
│ catálogo        │             │ Intel HEX        │
│ netlist         │             │ solver MNA DC    │
│ regras          │             │ runtime avr8js   │
│ schema .voltix  │             │ eventos          │
└─────────────────┘             └──────────────────┘
```

O fluxo de dados é unidirecional no documento (`Circuit → Netlist → RuleIssue[] → UI`) e orientado a eventos na simulação (`HEX + Circuit → eventos → UI`). A UI nunca inventa tensão, brilho ou serial: ela desenha o último evento recebido.

---

## 2. Workspaces

### `@voltix/core` — domínio

| Módulo | Responsabilidade |
| --- | --- |
| `boards/` | Pinagens do Uno R3 e Nano (porta/bit AVR, função, timer), 18 placas apenas de catálogo |
| `components/` | 69 componentes não-placa: pinos, dimensões, propriedades, modelo comportamental, notas |
| `circuit/netlist.ts` | Union-find de pinos + fios + conectividade interna da protoboard e de componentes |
| `circuit/rules.ts` | Regras elétricas independentes de UI, com severidade |
| `circuit/serialization.ts` | Schema zod, limites, `validateImportedProject` |
| `circuit/factory.ts` | Criação de instâncias, referências (`R1`, `LED1`), templates |
| `circuit/transform.ts` | Posição/rotação e projeção de pinos no mundo |
| `templates.ts` | Templates iniciais (LED, botão, sensor, etc.) |

O schema do projeto tem `format: "voltix-project"` e `formatVersion: 1`; a versão do documento é incrementada pelo servidor a cada save.

### `@voltix/sim` — execução

| Módulo | Responsabilidade |
| --- | --- |
| `hex.ts` | Parser Intel HEX com validação de checksum e limites de memória |
| `dc.ts` | Solver MNA DC com diodo iterativo, fontes de placa, pull-ups e botões |
| `runtime.ts` | `AvrSimulation`: CPU, portas B/C/D, Timer0/1/2, USART, ADC, TWI; traduz pinos em nós elétricos e emula PIR, chama, solo, joystick, teclado, encoder, motor de passo, buzzers, canais de LED e o bridge Bluetooth (HC-05/HC-06/HM-10) |
| `types.ts` | Contrato de eventos consumido pelo servidor e pela web |

### `apps/server` — orquestração

- **profile**: bancada local de usuário único (`local-bench`), criada no SQLite; sem contas, senhas ou sessões.
- **projects**: CRUD, autosave otimista, histórico das últimas 40 versões, exportação/importação.
- **compile**: monta o esboço em diretório temporário, executa `arduino-cli` isolado, valida o HEX, grava artefato e métricas.
- **simulation/hub**: um WebSocket por execução, tick de 20 ms, artefato do `runId` compilado, comandos de controle.
- **system**: saúde, capacidades reais do toolchain, catálogo e validação avulsa de circuito.

### `apps/web` — apresentação

- `pages/`: dashboard, catálogo, guias, configurações, onboarding, laboratório 3D e laboratório USB.
- `lab/`: store Zustand, hook de simulação, cena 3D com HUD de câmera/snap/nudge, modelos procedurais, editor Monaco, painéis e inspetor.
- `usb/`: catálogo de dispositivos HID, parser/compilador DuckyScript, host simulado e hook do laboratório USB (tudo no navegador).
- `state/`: perfil local, tema, toasts.
- `styles/global.css`: design system light-first, dark mode, layout do laboratório e responsividade.

### Bancada 3D

- `scene/LabScene.tsx` mantém `OrbitControls` (órbita, pan e zoom), arraste das peças no plano horizontal e snap configurável (1,27/2,54/5,08 mm ou livre). O passo escolhido vale para o arraste e para as setas do teclado (Shift = 5×).
- HUD no canto superior direito: enquadrar tudo (<kbd>0</kbd>), vista superior (<kbd>T</kbd>), focar seleção (<kbd>F</kbd>), snap e dicas. Duplo clique numa peça foca; <kbd>R</kbd> gira 90°.
- Durante o arraste, a câmera é desligada para o gesto não orbitar; o marcador mostra origem, destino e coordenadas X/Z em mm. A posição final entra no documento e é persistida pelo autosave.
- `scene/Models.tsx` desenha geometria procedural por componente (PCB, headers, shields, antenas e conectores) e lê o runtime apenas para estado visual — brilho, ângulo, conexão, cor.

### Painel Bluetooth

O painel inferior `Bluetooth` lista os HC-05/HC-06/HM-10 do circuito e conversa com o runtime pelo WebSocket: `connect`, `disconnect`, `at-on`, `at-off` e `send`. Mostra fiação, PIN, baud, endereço determinístico, contadores TX/RX/descartados e o log de bytes separado por direção (`host`, `from-host`, `board`, `at`, `system`). O inspetor do módulo oferece os mesmos comandos sem trocar de aba.

---

### Laboratório USB (`/usb`)

O laboratório USB é 100% cliente e não depende de firmware AVR nem de rede:

- `usb/devices.ts`: cinco perfis (USB Rubber Ducky, O.MG Cable, Bash Bunny, Digispark e USB Killer) com VID/PID ilustrativos, modos, limite de script e limitações declaradas.
- `usb/duckyscript.ts`: parser/compilador DuckyScript 1.0 — `STRING`, `STRINGLN`, `DELAY`, `DEFAULT_DELAY`, `REPEAT`, combos de modificadores e teclas especiais — que produz relatórios HID de 8 bytes (modificador + 6 keycodes) com keydown e keyup.
- `usb/host.ts`: host de desktop simulado com diálogo Executar, Prompt de Comando, Bloco de Notas, Caps Lock, bloqueio GUI+L e histórico. Comandos de rede ou shells são registrados e bloqueados, nunca executados.
- `usb/useUsbLab.ts`: enumeração, execução temporizada dos passos, gatilho remoto do O.MG, keylogger, volume do Bash Bunny e falha de porta do USB Killer; scripts e preferências ficam em `localStorage`.

O host, os VIDs e o teclado são modelos: relatórios HID e parser são reais, mas nenhuma tecla ou comando sai do navegador.

---

## 3. Modelo de documento

```ts
Project {
  id, ownerId, name, description, boardId,
  circuit: {
    schemaVersion: 1,
    boardInstanceId,
    instances: [{ id, componentId, reference, position, rotation, properties }],
    wires: [{ id, from: {instanceId,pinId}, to: {...}, color, waypoints? }]
  },
  firmware: { entryFile, files: [{path, content}], libraries },
  simulation: { speed, serialBaud, captureDigital, maxStepsPerTick },
  layout: { ...preferências visuais },
  version, createdAt, updatedAt
}
```

- Posições em **milímetros**, rotação em graus.
- `properties` guarda valores elétricos (`resistance`, `forwardVoltage`, `nominalCurrent`, `position` do potenciômetro, `lux`, `distanceCm`).
- Preferências de layout e velocidade são alteradas localmente no cliente e só entram no documento quando o usuário salva explicitamente — evita criar versões por trocar de aba.

### Netlist

1. Cada pino de cada instância vira um nó `instanceId:pinId`.
2. A conectividade **interna** de cada componente é aplicada (colunas da protoboard, pares do botão, trilhas das fontes).
3. Cada fio faz `union` entre dois pinos; fios duplicados e inválidos geram aviso.
4. Grupos resultantes viram nets determinísticos, ordenados naturalmente; a rede que contém um pino de ground da placa é a referência 0 V.

### Concorrência otimista

- `PUT /api/projects/:id/document` envia `{ project, baseVersion }`.
- O servidor compara `baseVersion` com a versão atual; se divergir, responde `409` com `{ serverVersion, project }`.
- A UI mostra o conflito com duas saídas: usar a versão do servidor ou rebasar e sobrescrever.
- O cliente mantém uma fila serial de saves (`saveChain`), marca `dirty` durante a edição e rebasa as pilhas de undo/redo após cada save bem-sucedido — sem isso, desfazer um item salvo produziria um 409 falso.

---

## 4. API HTTP

| Método | Rota | Observação |
| --- | --- | --- |
| `GET/PATCH` | `/api/profile` | Perfil local único (nome, nível, tema, onboarding) |
| `GET` | `/api/projects?filter=&q=&sort=&limit=` | Lista da bancada |
| `POST` | `/api/projects` | Cria a partir de template |
| `GET/PATCH/DELETE` | `/api/projects/:id` | Documento e metadados |
| `PUT` | `/api/projects/:id/document` | Save com `baseVersion` |
| `POST` | `/api/projects/:id/duplicate` | Cópia |
| `GET` | `/api/projects/:id/export` | Download `.voltix` |
| `POST` | `/api/projects/import` | Valida e cria projeto novo |
| `GET` | `/api/projects/:id/versions[/:version]` | Histórico |
| `POST` | `/api/projects/:id/compile` | `{ expectedVersion }` opcional |
| `GET` | `/api/projects/:id/compile-runs` | Execuções recentes |
| `GET` | `/api/compile/runs/:runId/artifact` | HEX |
| `GET` | `/api/system/capabilities` | Toolchain, sandbox, motor, limitações |
| `GET` | `/api/catalog/{components,boards,templates,examples,categories}` | Catálogo |
| `POST` | `/api/circuits/validate` | Regras sem persistir |
| `GET` | `/api/health` | Saúde |

Limites: corpo de 4 MB, 300 instâncias, 1 500 fios, 40 arquivos de firmware, 256 KB por arquivo, 1 MB total de firmware, nome 120 caracteres, descrição 4 000.

---

## 5. Protocolo WebSocket

Endpoint: `GET /api/projects/:id/sim` (upgrade). O perfil local é atribuído a todo request; a placa precisa ter `support.execute`.

**Cliente → servidor**

```json
{ "type": "start", "runId": "...", "speed": 1, "serialBaud": 9600 }
{ "type": "pause" } | { "type": "resume" } | { "type": "stop" }
{ "type": "speed", "value": 2 }
{ "type": "button", "instanceId": "SW1", "pressed": true }
{ "type": "input", "instanceId": "R1", "key": "position", "value": 75 }
{ "type": "serial", "text": "linha\n" }
{ "type": "bluetooth", "instanceId": "BT1", "action": "connect", "text": "1234" }
{ "type": "ping" }
```

**Servidor → cliente**

| Tipo | Conteúdo |
| --- | --- |
| `hello` | Placa, engine, clock, limites, baud |
| `state` | `preparing`, `running`, `paused`, `stopped`, `failed` |
| `pins` | Modo e valor lógico/tensão de cada pino |
| `components` | LED/RGB/7 segmentos/semáforo, botão, servo, HC-SR04, resistor, relé, PIR, chama, solo, joystick, teclado, encoder, motor de passo, buzzers e módulos Bluetooth |
| `voltages` | Tensão por net + rótulos |
| `digital` | Transições digitais amostradas (analisador lógico) |
| `serial` | `tx` (firmware → UI) e `rx` (UI → firmware) |
| `bluetooth` | Bytes do bridge: `host`, `from-host`, `board`, `at` e `system` |
| `metrics` | Ciclos, tempo simulado, razão de tempo real |
| `console` | Mensagens do runtime |
| `error` | Falha de execução |

O servidor limita mensagens de entrada a 64 KB, descarta excesso de amostras digitais e encerra sessões ociosas após 30 minutos. O tick é de 20 ms; o `speed` multiplica os ciclos executados por tick (0,25× a 8×).

---

## 6. Pipeline de compilação

1. Verifica se o projeto existe e, se enviado, `expectedVersion`.
2. Cria diretório temporário e grava o esboço: o arquivo de entrada vira `<sketchName>.ino`; os demais mantêm caminho relativo.
3. Resolve o FQBN da placa (`arduino:avr:uno`, `arduino:avr:nano`).
4. Executa `arduino-cli compile --fqbn ... --output-dir ... --no-color`.
   - Com `bwrap`: `--unshare-all`, `--die-with-parent`, `/usr`/`/lib`/`/bin` somente leitura, `ARDUINO_DIRECTORIES_DATA` somente leitura, diretório do esboço gravável, `HOME`/`TMPDIR` temporários, ambiente limpo.
   - Sem `bwrap`: processo local com `timeout` de 75 s e `HOME` temporário; a UI informa “sem isolamento de sistema de arquivos”.
5. Faz parse de diagnósticos (`arquivo:linha:coluna: error: ...`) e remove ANSI.
6. Valida o HEX com o parser de checksum e extrai tamanhos de flash/RAM do log.
7. Persiste `compile_runs` (status, log, diagnóstico, caminho do artefato, SHA-256) e devolve `runId`.

O `SimulationHub` só aceita `start` com um `runId` pertencente ao projeto; o HEX nunca vem do cliente.

---

## 7. Banco de dados

SQLite em modo WAL (`node:sqlite`), migrações versionadas:

- `users`: perfil local único (tema, onboarding). As colunas de senha existem por compatibilidade de schema e não são usadas.
- `projects` (documento JSON + metadados + versão), `project_versions` (histórico limitado a 40).
- `sessions`, `project_collaborators` e `project_likes`: tabelas legadas mantidas para abrir bancos antigos; não há UI nem uso no fluxo atual.
- `compile_runs` (log, diagnóstico, artefato, isolamento).

O documento completo fica em `projects.data`; colunas como `board_id`, `visibility` e `favorite` existem para consultas e listagens sem desserializar tudo.

---

## 8. Decisões e trade-offs

| Decisão | Motivo | Custo |
| --- | --- | --- |
| Monorepo com domínio em pacote separado | Regras elétricas testáveis sem browser/servidor | Build em ordem (core → sim → server → web) |
| `avr8js` em vez de emulador próprio | CPU AVR real, mantido e pequeno | Sem periféricos além dos implementados |
| Solver DC em vez de SPICE | Previsível, rápido, sem dependência nativa | Sem transitório/AC; componentes não lineares limitados |
| `bwrap` em vez de container | Não exige root/Docker | Sem rede também bloqueia download de bibliotecas |
| SQLite em vez de Postgres | Zero infraestrutura, backup trivial | Escala vertical; concorrência de escrita limitada |
| Bancada local sem login | Uso individual, abertura imediata, nenhum segredo para gerenciar | Não é multiusuário; `HOST` padrão é `127.0.0.1` |
| Geometria 3D procedural | Sem assets de licença ambígua; dimensões documentadas | Menos fotorrealismo |
| Preferências de layout locais | Evita versões e recompilações inúteis | Layout não acompanha o projeto entre dispositivos |

---

## 9. Onde estender

- **Nova placa integrada**: adicionar pinagem verificada em `packages/core/src/boards/`, mapear portas AVR em `@voltix/sim`, expor `support.execute/compile`. Sem isso, mantenha `supportTier: 'cataloged'`.
- **Novo componente comportamental**: definir `simulationModel`, implementar no `dc.ts` (elétrico) e no `runtime.ts` (estado/eventos), e desenhar o modelo 3D. Até lá, use `simulationModel: 'none'`.
- **Nova regra elétrica**: implementar em `rules.ts` com severidade e teste em `packages/core/test`.
- **Novo painel**: consumir os eventos já emitidos; não calcular física no componente.
