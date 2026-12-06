# Instalação, configuração e operação

## 1. Requisitos

| Item | Versão / observação |
| --- | --- |
| Linux x86-64 | Testado em Ubuntu 24.04 |
| Node.js | ≥ 22 (testado em 26.14); `node:sqlite` é nativo |
| npm | ≥ 10 |
| arduino-cli | 1.6.0 no caminho `.tools/arduino-cli` ou `ARDUINO_CLI_PATH` |
| Núcleo AVR | `arduino:avr@1.8.8` em `~/.arduino15` (ou `ARDUINO_DIRECTORIES_DATA`) |
| bubblewrap | Opcional, recomendado; `/usr/bin/bwrap` |
| Rede | Necessária apenas para instalar dependências e o núcleo AVR |

Não é necessário `sudo` para rodar o VOLTIX. `bwrap` só precisa existir e ser executável; o sandbox usa namespaces sem privilégios.

---

## 2. Instalar dependências do projeto

```bash
cd "Projeto Padrão"
npm install
```

Os workspaces são instalados juntos. O `arduino-cli` **não** é dependência npm.

---

## 3. Instalar o toolchain Arduino

### 3.1 arduino-cli local

```bash
mkdir -p .tools
curl -fsSL https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Linux_64bit.tar.gz \
  | tar -xz -C .tools arduino-cli
chmod +x .tools/arduino-cli
.tools/arduino-cli version
```

O servidor procura, nesta ordem: `ARDUINO_CLI_PATH`, `.tools/arduino-cli`, `~/.local/bin/arduino-cli`, `/usr/local/bin/arduino-cli`, `/usr/bin/arduino-cli`.

### 3.2 Núcleo AVR

```bash
.tools/arduino-cli core update-index
.tools/arduino-cli core install arduino:avr@1.8.8
.tools/arduino-cli core list
```

Saída esperada (resumo):

```
ID              Installed Latest Name
arduino:avr     1.8.8     1.8.8  Arduino AVR Boards
```

O VOLTIX usa `arduino:avr:uno` e `arduino:avr:nano`.

### 3.3 Bibliotecas

Somente as bibliotecas que acompanham o núcleo AVR são confiáveis neste ambiente:

- `Servo`, `Wire`, `SPI`, `EEPROM`, `LiquidCrystal`, `SoftwareSerial` (quando presentes no core).

O índice de bibliotecas pode estar **ausente ou expirado** (por exemplo, relógio do sistema adiantado). Nesse caso, instalar bibliotecas externas falha e a API `/api/system/capabilities` reporta `libraries.indexAvailable: false`. Isso **não** é falha de compilação: sketches que usam apenas o core compilam normalmente.

---

## 4. Rodar em desenvolvimento

```bash
npm run dev
```

- Web: `http://localhost:5173` (Vite com proxy `/api` e WebSocket).
- API: `http://localhost:8787`.
- Banco e artefatos: `./data` por padrão.

O script do servidor usa `tsx watch -C development`, que resolve os pacotes `@voltix/core` e `@voltix/sim` pelo **código-fonte**. O Vite faz o mesmo por alias. Não é preciso compilar os pacotes para desenvolver.

---

## 5. Build e produção

```bash
npm run build
NODE_ENV=production VOLTIX_DATA_DIR=./data PORT=8787 npm start
```

O servidor compilado (`apps/server/dist/index.js`) resolve os pacotes pelo **dist** (`packages/*/dist`). Por isso a ordem do build é core → sim → server → web. O servidor serve `apps/web/dist` na mesma porta.

> **Sem autenticação:** esta build é uma bancada local de usuário único. O servidor escuta em `127.0.0.1` por padrão. Se precisar expor na rede, coloque um proxy com autenticação e TLS na frente; o VOLTIX não tem login, senha nem sessão.

Checklist de produção:

- [ ] `npm run typecheck` e `npm test` verdes.
- [ ] `apps/web/dist/index.html` e `apps/server/dist/index.js` existem.
- [ ] `VOLTIX_DATA_DIR` em volume persistente e com backup.
- [ ] `bwrap` instalado (ou fallback documentado e aceito).
- [ ] Proxy reverso com TLS e upgrade de WebSocket para `/api/projects/:id/sim`.
- [ ] Acesso remoto protegido no proxy (não há autenticação na aplicação).
- [ ] `VOLTIX_ALLOWED_ORIGIN` se o frontend for servido em outro domínio.

Exemplo de Nginx (adicione autenticação — o VOLTIX não tem login):

```nginx
server {
  listen 443 ssl;
  server_name voltix.exemplo.com;

  # auth_basic "VOLTIX";
  # auth_basic_user_file /etc/nginx/voltix.htpasswd;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 3600s;
  }
}
```

O servidor usa `trustProxy: true`; mantenha o proxy controlando `X-Forwarded-For` para o rate limit por IP.

---

## 6. Variáveis de ambiente

| Variável | Padrão | Efeito |
| --- | --- | --- |
| `PORT` | `8787` | Porta HTTP/WS |
| `HOST` | `127.0.0.1` | Interface de escuta |
| `VOLTIX_DATA_DIR` | `./data` | Banco + artefatos |
| `VOLTIX_DB_PATH` | `<data>/voltix.db` | Caminho do SQLite |
| `VOLTIX_ARTIFACTS_DIR` | `<data>/artifacts` | HEX compilados |
| `VOLTIX_WEB_DIST` | `apps/web/dist` | SPA servida |
| `VOLTIX_COMPILE_TIMEOUT_MS` | `75000` | Timeout de compilação |
| `ARDUINO_CLI_PATH` | busca automática | Binário do arduino-cli |
| `ARDUINO_DIRECTORIES_DATA` | `~/.arduino15` | Núcleo e índice |
| `BWRAP_PATH` | busca automática | Sandbox |
| `VOLTIX_ALLOWED_ORIGIN` | — | Origem extra liberada no CORS |
| `LOG_LEVEL` | `info` | Nível do Pino/Fastify |

---

## 7. Banco de dados

As migrações rodam automaticamente na inicialização. Para aplicar manualmente e sair:

```bash
npm run db:migrate
```

Backup consistente (servidor parado ou com WAL checkpoint):

```bash
sqlite3 data/voltix.db ".backup 'backup-voltix.db'"
cp -r data/artifacts backup-artifacts
```

O histórico mantém as **últimas 40 versões** por projeto. Arquivos HEX antigos podem permanecer em `artifacts/`; a limpeza não é automática.

Na primeira inicialização, o perfil local `local-bench` é criado. Se o banco vier de uma versão com login, os projetos existentes são adotados por esse perfil para não desaparecerem. Tabelas de contas antigas permanecem no arquivo, mas não há rota de autenticação ativa.

---

## 8. Testes e verificação

```bash
npm test          # 59 testes: core, sim, servidor e parser/host USB
npm run typecheck # todos os workspaces
npm run build     # produção
```

Os testes de servidor compilam firmware real; portanto precisam do toolchain e, idealmente, de `bwrap`. Sem toolchain, os testes de compilação falham de forma explícita — não são “pulados silenciosamente”.

Ver [TEST-REPORT.md](../TEST-REPORT.md) para os resultados e o ambiente exatos da última execução.

---

## 9. Problemas comuns

| Sintoma | Diagnóstico / solução |
| --- | --- |
| `Toolchain indisponível` na UI | `arduino-cli` fora do PATH esperado ou núcleo AVR ausente. Rode `.tools/arduino-cli core list`. |
| Compilação ok, mas `isolation` diz “processo local” | `bwrap` não encontrado. Instale `bubblewrap` ou defina `BWRAP_PATH`. |
| “Índice de bibliotecas ausente/expirado” | Relógio do sistema incorreto ou índice não baixado. Só o core AVR compila até corrigir. |
| `SQLITE_EXPERIMENTAL` no log | Aviso do `node:sqlite` em algumas versões do Node; não afeta o funcionamento. |
| `EADDRINUSE` | Outra instância na porta. Use `PORT=...`. |
| WebSocket não conecta atrás de proxy | Falta upgrade de `Upgrade`/`Connection` ou o proxy bloqueia `/api`. |
| `VERSION_CONFLICT` frequente | Duas abas editando o mesmo projeto. A UI oferece usar o servidor ou rebasar. |
| Compilação de placa do catálogo recusada | Correto: somente Uno/Nano têm `compile: true`. |
| LCD/buzzer não reagem na simulação | Sem modelo comportamental nesta versão (ver [LIMITACOES.md](LIMITACOES.md)). |

---

## 10. Limpeza

Para reiniciar do zero em desenvolvimento:

```bash
rm -rf data
npm run dev
```

As migrações recriam o schema e um banco vazio. O perfil local `local-bench` é criado automaticamente na primeira inicialização; não há conta para cadastrar.
