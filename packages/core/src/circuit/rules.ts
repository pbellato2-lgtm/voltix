import type { Circuit, PinRef } from '../types.js';
import { getPart } from '../components/index.js';
import { computeNetlist, netOf, pinKey, type Netlist, type NetlistNet } from './netlist.js';

export type RuleSeverity = 'error' | 'warning' | 'suspect' | 'info';

export interface RuleIssue {
  id: string;
  code: string;
  severity: RuleSeverity;
  title: string;
  message: string;
  help?: string;
  pins?: PinRef[];
  netId?: string;
}

const SEVERITY_ORDER: Record<RuleSeverity, number> = { error: 0, warning: 1, suspect: 2, info: 3 };

function isBoardPin(componentId: string): boolean {
  return getPart(componentId)?.category === 'boards';
}

function boardPinLabels(net: NetlistNet | undefined): string[] {
  return (net?.pins ?? []).filter((p) => isBoardPin(p.componentId)).map((p) => p.pinLabel.toUpperCase());
}

function netHasBoardPower(net: NetlistNet | undefined): boolean {
  return boardPinLabels(net).some((l) => ['5V', '3V3', 'VIN', 'IOREF'].includes(l));
}

function netHasBoardGround(net: NetlistNet | undefined): boolean {
  return (net?.pins ?? []).some((p) => isBoardPin(p.componentId) && p.role === 'ground');
}

function netHasBoardIO(net: NetlistNet | undefined): boolean {
  return (net?.pins ?? []).some((p) => isBoardPin(p.componentId) && (p.role === 'io' || p.role === 'pwm'));
}

/** Tensão nominal conhecida no nó, em volts; null quando não determinável. */
function netVoltage(net: NetlistNet | undefined, circuit: Circuit): number | null {
  if (!net) return null;
  for (const p of net.pins) {
    if (!isBoardPin(p.componentId)) continue;
    const label = p.pinLabel.toUpperCase();
    if (label === '5V' || label === 'IOREF') return 5;
    if (label === '3V3') return 3.3;
    if (label === 'VIN') {
      const boardInstance = circuit.instances.find((i) => i.id === p.instanceId);
      const source = boardInstance?.properties.powerSource;
      return source === 'vin' ? 9 : 5;
    }
  }
  for (const p of net.pins) {
    const part = getPart(p.componentId);
    if (!part) continue;
    if (part.id === 'psu-5v') {
      const inst = circuit.instances.find((i) => i.id === p.instanceId);
      const v = Number(inst?.properties.voltage ?? 5);
      return Number.isFinite(v) ? v : 5;
    }
    if (part.id === 'battery-9v') return 9;
    if (part.id === 'battery-aa-4x') return Number(circuit.instances.find((i) => i.id === p.instanceId)?.properties.voltage ?? 6);
  }
  return null;
}

function roleOf(circuit: Circuit, ref: PinRef) {
  const inst = circuit.instances.find((i) => i.id === ref.instanceId);
  const part = inst ? getPart(inst.componentId) : undefined;
  return part?.pins.find((p) => p.id === ref.pinId);
}

function pinRoleDisplay(circuit: Circuit, ref: PinRef): string {
  const inst = circuit.instances.find((i) => i.id === ref.instanceId);
  const role = roleOf(circuit, ref);
  return `${inst?.reference ?? '?'}.${role?.label ?? ref.pinId}`;
}

export interface RuleResult {
  issues: RuleIssue[];
  counts: Record<RuleSeverity, number>;
  netlist: Netlist;
}

/**
 * Verificações estáticas baseadas na topologia elétrica.
 * Só classifica como `error` o que é conclusivo pela netlist; incertezas viram
 * `suspect` e ausência de dados vira `info`.
 */
export function validateCircuit(circuit: Circuit): RuleResult {
  const netlist = computeNetlist(circuit);
  const issues: RuleIssue[] = [];

  for (const n of netlist.issues) {
    issues.push({
      id: `netlist:${n.code}:${n.pin?.instanceId ?? 'x'}:${n.pin?.pinId ?? ''}`,
      code: n.code,
      severity: 'error',
      title: 'Fio inválido',
      message: n.message,
      pins: n.pin ? [n.pin] : undefined,
    });
  }

  if (!circuit.boardInstanceId) {
    issues.push({
      id: 'project:no-board',
      code: 'NO_BOARD',
      severity: 'error',
      title: 'Projeto sem placa',
      message: 'O circuito não possui uma placa principal definida.',
      help: 'Escolha uma placa no topo do laboratório.',
    });
  }

  const boardInstance = circuit.instances.find((i) => i.id === circuit.boardInstanceId);
  const boardPart = boardInstance ? getPart(boardInstance.componentId) : undefined;
  if (boardInstance && boardPart && !boardPart.support.logical) {
    issues.push({
      id: 'project:unsupported-board',
      code: 'BOARD_NOT_SIMULATED',
      severity: 'warning',
      title: 'Placa sem perfil elétrico',
      message: `${boardPart.name} ainda não possui perfil de pinos e simulação no VOLTIX.`,
    });
  }

  // Curto entre trilhos de alimentação no mesmo nó.
  for (const net of netlist.nets) {
    if (netHasBoardPower(net) && netHasBoardGround(net)) {
      const powerPins = net.pins.filter((p) => isBoardPin(p.componentId) && p.role === 'power');
      const groundPins = net.pins.filter((p) => isBoardPin(p.componentId) && p.role === 'ground');
      issues.push({
        id: `short:${net.id}`,
        code: 'POWER_SHORT',
        severity: 'error',
        title: 'Curto entre alimentação e terra',
        message: `O nó ${net.id} liga um trilho de alimentação diretamente ao GND da placa.`,
        help: 'Remova o fio entre alimentação e GND antes de energizar o circuito. O solver DC reportará erro e as tensões não serão confiáveis.',
        netId: net.id,
        pins: [...powerPins, ...groundPins].map((p) => ({ instanceId: p.instanceId, pinId: p.pinId })),
      });
    }
  }

  // Múltiplas fontes de tensão no mesmo nó.
  for (const net of netlist.nets) {
    const sources = net.pins.filter((p) => {
      const part = getPart(p.componentId);
      if (!part) return false;
      if (part.category === 'boards' && p.role === 'power') return ['5V', '3V3', 'VIN'].includes(p.pinLabel.toUpperCase());
      return part.id === 'psu-5v' || part.id === 'battery-9v' || part.id === 'battery-aa-4x';
    });
    if (sources.length > 1) {
      const voltages = new Set(sources.map((p) => netVoltage({ ...net, pins: [p] }, circuit)));
      issues.push({
        id: `multi-source:${net.id}`,
        code: 'MULTIPLE_SOURCES',
        severity: voltages.size > 1 ? 'error' : 'warning',
        title: 'Mais de uma fonte no mesmo nó',
        message: voltages.size > 1
          ? 'Fontes com tensões diferentes estão ligadas ao mesmo nó elétrico.'
          : 'Duas fontes estão ligadas em paralelo ao mesmo nó. Confirme se isso é intencional e se as fontes toleram operação conjunta.',
        netId: net.id,
        pins: sources.map((p) => ({ instanceId: p.instanceId, pinId: p.pinId })),
        help: 'Em bancada, fontes em paralelo só são seguras quando projetadas para compartilhar corrente.',
      });
    }
  }

  // Pinos de I/O da placa interligados entre si.
  for (const net of netlist.nets) {
    const ioPins = net.pins.filter((p) => isBoardPin(p.componentId) && (p.role === 'io' || p.role === 'pwm'));
    if (ioPins.length > 1) {
      issues.push({
        id: `io-tie:${net.id}`,
        code: 'BOARD_IO_TIED',
        severity: 'warning',
        title: 'Pinos do microcontrolador interligados',
        message: `${ioPins.map((p) => p.pinLabel).join(', ')} estão no mesmo nó. Se um pino for saída HIGH e outro LOW, há curto pelo driver do microcontrolador.`,
        netId: net.id,
        pins: ioPins.map((p) => ({ instanceId: p.instanceId, pinId: p.pinId })),
      });
    }
  }

  for (const instance of circuit.instances) {
    const part = getPart(instance.componentId);
    if (!part) continue;

    // LED: verificação de polaridade e de corrente limitada.
    if (part.simulationModel === 'led') {
      const netA = netOf(netlist, { instanceId: instance.id, pinId: 'A' });
      const netK = netOf(netlist, { instanceId: instance.id, pinId: 'K' });
      const driven = (net: NetlistNet | undefined) => netHasBoardPower(net) || netHasBoardIO(net);
      const grounded = (net: NetlistNet | undefined) => netHasBoardGround(net);
      if (netA && netK && driven(netA) && grounded(netK)) {
        issues.push({
          id: `led-direct:${instance.id}`,
          code: 'LED_NO_RESISTOR',
          severity: 'error',
          title: 'LED sem resistor limitador',
          message: `${instance.reference} está ligado diretamente entre ${pinRoleDisplay(circuit, { instanceId: instance.id, pinId: 'A' })} e GND. A corrente excederia o limite do LED e do pino.`,
          help: 'Insira um resistor em série (por exemplo 220 Ω a 1 kΩ para 5 V) entre o pino e o ânodo do LED.',
          pins: [
            { instanceId: instance.id, pinId: 'A' },
            { instanceId: instance.id, pinId: 'K' },
          ],
        });
      } else if (netA && netK && grounded(netA) && driven(netK)) {
        issues.push({
          id: `led-reverse:${instance.id}`,
          code: 'LED_REVERSED',
          severity: 'error',
          title: 'LED em polaridade invertida',
          message: `O ânodo de ${instance.reference} está ligado ao lado de GND/baixo e o cátodo ao lado energizado. O LED ficará bloqueado e não acenderá.`,
          help: 'Inverta os terminais: ânodo para o lado positivo, cátodo para GND (ou para o resistor que vai ao GND).',
          pins: [
            { instanceId: instance.id, pinId: 'A' },
            { instanceId: instance.id, pinId: 'K' },
          ],
        });
      } else if (netA && netK) {
        const touchesResistor = [...netA.pins, ...netK.pins].some((p) => {
          const comp = getPart(p.componentId);
          return comp?.simulationModel === 'resistor';
        });
        const bothConnected = netA.pins.length > 1 && netK.pins.length > 1;
        if (bothConnected && !touchesResistor && !(grounded(netA) || grounded(netK) || driven(netA) || driven(netK))) {
          issues.push({
            id: `led-suspect:${instance.id}`,
            code: 'LED_NO_SERIES_RESISTOR',
            severity: 'suspect',
            title: 'LED sem resistor visível',
            message: `Não há resistor conectado aos dois nós de ${instance.reference}. Se a fonte for um GPIO, isso pode exceder a corrente segura.`,
            help: 'Adicione um resistor em série. Esta análise é topológica: a corrente só é confirmada pelo solver quando a fonte está definida.',
            pins: [
              { instanceId: instance.id, pinId: 'A' },
              { instanceId: instance.id, pinId: 'K' },
            ],
          });
        }
      }
      if (netA?.pins.length === 1 || netK?.pins.length === 1) {
        issues.push({
          id: `led-floating:${instance.id}`,
          code: 'LED_UNCONNECTED',
          severity: 'info',
          title: 'LED com terminal desconectado',
          message: `${instance.reference} possui um terminal sem conexão. O componente não acenderá até que ambos os lados estejam ligados.`,
          pins: [{ instanceId: instance.id, pinId: netA?.pins.length === 1 ? 'A' : 'K' }],
        });
      }
    }

    // Botão entre alimentação e GND: curto no momento do pressionamento.
    if (part.simulationModel === 'pushbutton') {
      const left = netOf(netlist, { instanceId: instance.id, pinId: '1' });
      const right = netOf(netlist, { instanceId: instance.id, pinId: '3' });
      const powerSide = netHasBoardPower(left) || netHasBoardPower(right);
      const groundSide = netHasBoardGround(left) || netHasBoardGround(right);
      if (powerSide && groundSide) {
        issues.push({
          id: `button-short:${instance.id}`,
          code: 'BUTTON_SHORT',
          severity: 'error',
          title: 'Botão causa curto ao pressionar',
          message: `${instance.reference} liga alimentação a GND quando pressionado.`,
          help: 'Use um resistor de pull-up/pull-down e ligue o botão entre o pino de entrada e GND (ou 5 V), não entre os dois trilhos.',
          pins: [
            { instanceId: instance.id, pinId: '1' },
            { instanceId: instance.id, pinId: '3' },
          ],
        });
      }
    }

    // Compatibilidade de tensão.
    for (const pin of part.pins) {
      if (!pin.voltageMax) continue;
      const net = netOf(netlist, { instanceId: instance.id, pinId: pin.id });
      const supply = netVoltage(net, circuit);
      if (supply !== null && supply > pin.voltageMax) {
        issues.push({
          id: `voltage:${instance.id}:${pin.id}`,
          code: 'VOLTAGE_EXCEEDED',
          severity: 'warning',
          title: 'Tensão acima do limite do componente',
          message: `${instance.reference}.${pin.label} aceita até ${pin.voltageMax.toLocaleString('pt-BR')} V, mas o nó contém aproximadamente ${supply.toLocaleString('pt-BR')} V.`,
          help: 'Use level shifter, divisor ou alimente o módulo pela tensão correta. A tensão é nominal; picos não são avaliados.',
          netId: net?.id,
          pins: [{ instanceId: instance.id, pinId: pin.id }],
        });
      }
    }

    // Componentes simples sem conexão.
    if (['led', 'resistor', 'pushbutton'].includes(part.simulationModel)) {
      const connected = part.pins.filter((pin) => {
        const net = netOf(netlist, { instanceId: instance.id, pinId: pin.id });
        return net && net.pins.length > 1;
      });
      if (connected.length === 0 && part.pins.length <= 4) {
        issues.push({
          id: `unconnected:${instance.id}`,
          code: 'COMPONENT_UNCONNECTED',
          severity: 'info',
          title: 'Componente sem conexões',
          message: `${instance.reference} (${part.name}) está no circuito, mas nenhum terminal está ligado.`,
          help: 'Arraste a partir de um pino no modo Fio para conectar. Componentes soltos não afetam a simulação.',
        });
      }
    }
  }

  // Aviso quando há um resistor isolado ou valor zero.
  for (const instance of circuit.instances) {
    const part = getPart(instance.componentId);
    if (part?.simulationModel !== 'resistor') continue;
    const resistance = Number(instance.properties.resistance ?? 220);
    if (resistance <= 0) {
      issues.push({
        id: `resistor-zero:${instance.id}`,
        code: 'RESISTOR_ZERO',
        severity: 'error',
        title: 'Resistor com valor zero',
        message: `${instance.reference} está configurado com 0 Ω, comportando-se como curto.`,
        help: 'Defina um valor maior que zero ou remova o componente.',
      });
    }
  }

  // Sem GND em circuito com mais de um componente.
  if (circuit.instances.length > 1 && !netlist.nets.some(netHasBoardGround)) {
    issues.push({
      id: 'project:no-ground',
      code: 'NO_GROUND_REFERENCE',
      severity: 'warning',
      title: 'Circuito sem referência de GND',
      message: 'Nenhum componente está conectado ao terra da placa. Os sinais não têm referência comum.',
      help: 'Ligue os GNDs das fontes/módulos ao GND do Arduino. Sem referência comum, as leituras não são confiáveis.',
    });
  }

  issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.title.localeCompare(b.title, 'pt-BR'));

  const counts: Record<RuleSeverity, number> = { error: 0, warning: 0, suspect: 0, info: 0 };
  for (const issue of issues) counts[issue.severity]++;

  return { issues, counts, netlist };
}

export function rulesSummary(result: RuleResult): string {
  const { counts } = result;
  const parts: string[] = [];
  if (counts.error) parts.push(`${counts.error} erro${counts.error > 1 ? 's' : ''}`);
  if (counts.warning) parts.push(`${counts.warning} aviso${counts.warning > 1 ? 's' : ''}`);
  if (counts.suspect) parts.push(`${counts.suspect} suspeita${counts.suspect > 1 ? 's' : ''}`);
  if (counts.info) parts.push(`${counts.info} info${counts.info > 1 ? 's' : ''}`);
  return parts.length ? parts.join(' · ') : 'Nenhum problema encontrado';
}

void pinKey;
