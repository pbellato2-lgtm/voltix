# Contribuindo com o VOLTIX

O projeto é aberto sob MIT. A bancada é local e não tem login: qualquer clone roda com um perfil único (`local-bench`) criado no SQLite.

## Preparar o ambiente

```bash
npm install
npm run dev        # Vite em :5173, API em :8787
```

Para compilar firmware de verdade, siga [docs/INSTALACAO.md](docs/INSTALACAO.md) (arduino-cli + núcleo AVR + bubblewrap opcional).

## Antes de abrir uma mudança

```bash
npm run typecheck
npm test
npm run build
```

- `npm test` tem 59 testes; o teste de compilação real é executado quando o toolchain está disponível e é ignorado com aviso quando não está. Nenhum teste “passa” fingindo que compilou.
- Não introduza “modo demonstração” que finja compilação, tensão ou serial. Se algo não é modelado, declare em [docs/LIMITACOES.md](docs/LIMITACOES.md) e na UI.
- Regras elétricas novas vão em `packages/core/src/circuit/rules.ts` com teste.
- Componentes novos precisam de pinos, dimensões, `simulationModel` honesto e modelo 3D.
- A cena 3D é procedural; não importe malhas de licença ambígua.

## Estilo

- TypeScript estrito, ESM, sem dependências nativas no runtime.
- Domínio (`@voltix/core`, `@voltix/sim`) não importa React.
- UI em PT-BR, light-first, com foco visível e `prefers-reduced-motion`.
- Mensagens de erro explicam a causa e o próximo passo técnico.

## Dados e privacidade

O servidor não tem autenticação. Por padrão escuta em `127.0.0.1`. Não proponha expor a porta publicamente sem um proxy com autenticação; veja [docs/LIMITACOES.md](docs/LIMITACOES.md).

## Licença

Ao contribuir, você concorda que o código entra sob a licença MIT do projeto. Dependências de terceiros mantêm suas licenças; consulte [ATTRIBUTION.md](ATTRIBUTION.md).
