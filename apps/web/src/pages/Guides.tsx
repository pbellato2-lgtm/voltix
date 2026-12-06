import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle2, Cpu, FlaskConical, Gauge, Lightbulb, ShieldCheck, Zap } from 'lucide-react';

const SECTIONS = [
  { id: 'fluxo', label: 'Fluxo completo' },
  { id: 'placas', label: 'Placas e suporte' },
  { id: 'solver', label: 'Solver elétrico' },
  { id: 'simulacao', label: 'Simulação AVR' },
  { id: 'limites', label: 'Limites honestos' },
];

export function GuidesPage() {
  return (
    <div className="page" style={{ maxWidth: 1080 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Aprender fazendo</div>
          <h1>Guias do laboratório</h1>
          <p>
            Documentação curta e técnica do que existe de verdade no VOLTIX. Nenhum recurso é descrito como pronto se o código não executa o que está
            escrito aqui.
          </p>
        </div>
        <div className="page-head-actions">
          <Link to="/" className="btn">
            <FlaskConical size={15} /> Ir para a bancada
          </Link>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: 28, alignItems: 'start' }}>
        <nav aria-label="Seções do guia" style={{ position: 'sticky', top: 84, display: 'grid', gap: 2 }}>
          {SECTIONS.map((section) => (
            <a key={section.id} className="nav-item" href={`#${section.id}`} style={{ textDecoration: 'none' }}>
              <BookOpen aria-hidden />
              <span>{section.label}</span>
            </a>
          ))}
        </nav>
        <div style={{ display: 'grid', gap: 22 }}>
          <section id="fluxo" className="card card-pad">
            <div className="eyebrow">01 · fluxo</div>
            <h2 style={{ marginTop: 6 }}>Do zero ao LED piscando</h2>
            <p className="small muted" style={{ marginTop: 6 }}>
              Este é o caminho que o relatório de testes percorre de ponta a ponta.
            </p>
            <ol style={{ paddingLeft: 20, display: 'grid', gap: 12, marginTop: 16, fontSize: 13, lineHeight: 1.6 }}>
              <li>
                <strong>Crie um projeto</strong> pela dashboard e escolha o template “LED externo com resistor”. Ele já vem com Uno R3, protoboard,
                resistor de 220 Ω, LED e os quatro fios conectados.
              </li>
              <li>
                <strong>Confira o circuito</strong> na vista 3D. Selecione o resistor e o LED para ver valores no inspetor. O painel Problemas recalcula
                a netlist e aponta curtos, polaridade e corrente.
              </li>
              <li>
                <strong>Compile</strong> no botão superior. O servidor escreve o sketch em um diretório temporário, roda <code>arduino-cli</code> dentro
                de bubblewrap (sem rede) e valida o Intel HEX gerado.
              </li>
              <li>
                <strong>Execute</strong>. A compilação bem-sucedida inicia o ATmega328P virtual e envia eventos por WebSocket. O LED 3D acende com a
                corrente calculada pelo solver, não com uma cor fixa.
              </li>
              <li>
                <strong>Observe</strong> serial, osciloscópio e analisador lógico. A UART é emulada pela avr8js; os timers geram PWM de verdade e os
                pinos digitais registram transições com timestamp de ciclo.
              </li>
              <li>
                <strong>Salve e reabra</strong>. O autosave envia o documento versionado; recarregar a página reabre o mesmo circuito e firmware.
              </li>
            </ol>
            <div className="notice info" style={{ marginTop: 18 }}>
              <Gauge size={15} />
              <span>
                Para testar o botão, use o template “Botão controla LED” e clique no botão 3D ou no cartão do inspetor durante a execução. O pino 2 tem
                pull-up interno; pressionar liga o nó ao GND.
              </span>
            </div>
          </section>

          <section id="placas" className="card card-pad">
            <div className="eyebrow">02 · placas</div>
            <h2 style={{ marginTop: 6 }}>Uno R3 e Nano: suporte completo</h2>
            <p className="small muted" style={{ marginTop: 6 }}>
              A pinagem ATmega328P foi modelada pino a pino e conferida com o datasheet da placa. As duas placas usam o mesmo compilador e o mesmo
              runtime, com mapeamentos de pinos diferentes.
            </p>
            <div className="board-specs" style={{ marginTop: 16, fontSize: 12 }}>
              <span>
                Compilador <strong>arduino-cli + arduino:avr 1.8.8</strong>
              </span>
              <span>
                Runtime <strong>avr8js 0.21.1</strong>
              </span>
              <span>
                Clock <strong>16 MHz</strong>
              </span>
              <span>
                Flash <strong>32 KB</strong>
              </span>
              <span>
                SRAM <strong>2 KB</strong>
              </span>
              <span>
                ADC <strong>10 bits, 6 canais (Uno)</strong>
              </span>
            </div>
            <p className="small muted" style={{ marginTop: 14, lineHeight: 1.6 }}>
              Outras 18 placas aparecem no catálogo com especificações e notas, mas sem botão de simular. Tentar compilar para elas retorna um erro
              explícito de recurso não suportado. Isso é intencional: o produto não deve fingir suporte.
            </p>
            <div className="chip-row" style={{ marginTop: 14 }}>
              <span className="badge badge-success">Uno R3 · integrated</span>
              <span className="badge badge-success">Nano · integrated</span>
              <span className="badge">Mega, Leonardo, Due, ESP32… · cataloged</span>
            </div>
          </section>

          <section id="solver" className="card card-pad">
            <div className="eyebrow">03 · elétrica</div>
            <h2 style={{ marginTop: 6 }}>Como o brilho do LED é decidido</h2>
            <div style={{ display: 'grid', gap: 10, marginTop: 14, fontSize: 13, lineHeight: 1.65 }}>
              <p>
                A cada passo de simulação, o VLTIX monta um sistema MNA com os nós da netlist. Resistores entram como condutância linear; o LED entra
                como diodo com tensão de joelho V<sub>f</sub> e resistência série interna. A iteração liga/desliga o diodo até convergir, e a corrente
                resultante é dividida pela nominal para gerar o brilho visual.
              </p>
              <p>
                Pull-ups internos são modelados como 35 kΩ até VCC. Botões fechados são resistores de 1 Ω. Fontes externas só são consideradas quando o
                terminal negativo está no nó de GND da placa. Nós sem caminho para uma fonte retornam tensão nula — não inventamos 0 V.
              </p>
              <p>
                O solver cobre DC. Capacitores, indutores, transistores e portas lógicas não são simulados eletricamente. Componentes sem modelo aparecem
                com a tag “modelo elétrico simples” no catálogo.
              </p>
            </div>
          </section>

          <section id="simulacao" className="card card-pad">
            <div className="eyebrow">04 · runtime</div>
            <h2 style={{ marginTop: 6 }}>O que a avr8js executa</h2>
            <div className="status-list" style={{ marginTop: 14 }}>
              {[
                'CPU ATmega328P com conjunto de instruções AVR completo',
                'GPIO com direção, pull-up e leitura por nível de tensão da netlist',
                'UART0 com TX/RX, monitor serial e envio de linhas',
                'Timer0/1/2 com millis(), delay() e PWM nos pinos OC',
                'ADC de 10 bits com tensão entregue pelo solver DC',
                'TWI inicializado com stub — não há display I²C emulado',
              ].map((item) => (
                <div key={item} className="status-row">
                  <CheckCircle2 size={14} style={{ color: 'var(--signal)', flex: 'none', marginTop: 2 }} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>

          <section id="limites" className="card card-pad">
            <div className="eyebrow">05 · limites</div>
            <h2 style={{ marginTop: 6 }}>O que ainda não existe</h2>
            <p className="small muted" style={{ marginTop: 6 }}>
              Transparência é parte da engenharia. Estes pontos são limitações reais desta versão:
            </p>
            <ul style={{ paddingLeft: 20, display: 'grid', gap: 8, marginTop: 12, fontSize: 12.5, lineHeight: 1.6 }}>
              <li>Bibliotecas externas não são instaladas automaticamente; o índice do arduino-cli pode estar expirado sem rede. O núcleo AVR e suas bibliotecas (Servo, Wire, SPI, EEPROM, LiquidCrystal) funcionam.</li>
              <li>Somente Uno R3 e Nano executam. Mega, Leonardo, ESP32 e Raspberry Pi Pico são referência de catálogo.</li>
              <li>Display I²C, SPI escravo e USB serial do ATmega16U2 não são emulados. A UART é ligada diretamente ao monitor.</li>
              <li>O solver é DC e não modela transitórios, capacitância, indutância ou semicondutores além do LED.</li>
              <li>O VOLTIX é uma bancada local de usuário único: não há login, contas ou colaboração em tempo real. O link <code>/p/:id</code> abre uma leitura somente leitura e pode ser duplicado.</li>
            </ul>
            <div className="notice warn" style={{ marginTop: 16 }}>
              <ShieldCheck size={15} />
              <span>
                Compilação roda em bubblewrap quando disponível: sem rede, sistema somente leitura e HOME temporário. Sem bubblewrap, o servidor usa
                timeout e diretório temporário, mas sem isolamento de rede — o modo é informado na resposta da compilação.
              </span>
            </div>
          </section>

          <div className="card card-pad" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <span className="metric-icon">
              <Lightbulb size={16} />
            </span>
            <div style={{ flex: 1, minWidth: 220 }}>
              <h3>Pronto para montar?</h3>
              <p className="small muted">Comece com o template de LED e veja o primeiro HEX real em segundos.</p>
            </div>
            <Link to="/?new=1" className="btn btn-primary">
              <Zap size={15} /> Criar projeto
            </Link>
            <Link to="/catalog" className="btn">
              <Cpu size={15} /> Ver catálogo <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
