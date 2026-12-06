import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import type { BoardDef, ComponentDef, ComponentInstance, Project } from '@voltix/core';
import type { ComponentRuntimeState } from '../../lib/types';
import { createBreadboardTexture, createUnoTexture, LED_COLORS, resistorBandColors } from './textures';

const GOLD = '#d6b25e';
const STEEL = '#b9bfc7';
const PCB = '#0f6b48';

function useTexture(factory: () => THREE.CanvasTexture, deps: unknown[] = []) {
  const texture = useMemo(factory, deps);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

interface VisualProps {
  instance: ComponentInstance;
  part: ComponentDef;
  runtime?: ComponentRuntimeState;
  selected: boolean;
  simActive: boolean;
  onSelect: () => void;
  onButton?: (pressed: boolean) => void;
  onInput?: (key: string, value: unknown) => void;
}

function selectedEdges(dimensions: { width: number; height: number; depth: number }, selected: boolean, y = 0) {
  if (!selected) return null;
  return (
    <lineSegments position={[0, y + dimensions.height / 2, 0]}>
      <edgesGeometry args={[new THREE.BoxGeometry(dimensions.width + 3, dimensions.height + 3, dimensions.depth + 3)]} />
      <lineBasicMaterial color="#4f7cff" transparent opacity={0.9} />
    </lineSegments>
  );
}

/** Header plástico + pinos dourados nas âncoras elétricas reais do módulo. */
function ModulePins({ part }: { part: ComponentDef }) {
  const groups = useMemo(() => {
    const map = new Map<string, Array<{ x: number; y: number; z: number }>>();
    for (const pin of part.pins) {
      const key = pin.group ?? 'header';
      const list = map.get(key) ?? [];
      list.push({ x: pin.anchor.x, y: pin.anchor.y, z: pin.anchor.z });
      map.set(key, list);
    }
    return [...map.values()];
  }, [part]);

  return (
    <group>
      {groups.map((pins, groupIndex) => {
        const xs = pins.map((pin) => pin.x);
        const zs = pins.map((pin) => pin.z);
        const ys = pins.map((pin) => pin.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minZ = Math.min(...zs);
        const maxZ = Math.max(...zs);
        const y = Math.max(...ys);
        return (
          <group key={groupIndex}>
            <mesh position={[(minX + maxX) / 2, y + 0.7, (minZ + maxZ) / 2]} castShadow>
              <boxGeometry args={[Math.max(2.54, maxX - minX + 2.2), 1.8, Math.max(2.54, maxZ - minZ + 2.2)]} />
              <meshStandardMaterial color="#15181c" roughness={0.72} />
            </mesh>
            {pins.map((pin, index) => (
              <mesh key={index} position={[pin.x, y + 1.7, pin.z]} castShadow>
                <boxGeometry args={[0.62, 2.8, 0.62]} />
                <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** Rótulo gravado no shield metálico de um módulo. */
function useModuleLabel(text: string, color = '#22262c') {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = color;
    ctx.font = 'bold 30px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 11), 128, 34);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.anisotropy = 4;
    return result;
  }, [text, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

/** PCB com furos de montagem e parafusos, usado por vários breakouts. */
function PcbBase({ part, thickness = 2.2, color }: { part: ComponentDef; thickness?: number; color?: string }) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  const inset = Math.min(3.2, Math.min(w, d) * 0.12);
  return (
    <group>
      <mesh position={[0, thickness / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, thickness, d]} />
        <meshStandardMaterial color={color ?? part.appearance?.bodyColor ?? PCB} roughness={0.58} metalness={0.08} />
      </mesh>
      {[
        [-w / 2 + inset, -d / 2 + inset],
        [w / 2 - inset, -d / 2 + inset],
        [-w / 2 + inset, d / 2 - inset],
        [w / 2 - inset, d / 2 - inset],
      ].map(([x, z], index) => (
        <group key={index} position={[x!, thickness + 0.1, z!]}>
          <mesh>
            <cylinderGeometry args={[1.05, 1.05, 0.25, 14]} />
            <meshStandardMaterial color="#0d1116" metalness={0.4} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.72, 0.72, 0.3, 12]} />
            <meshStandardMaterial color="#b8a15e" metalness={0.8} roughness={0.28} />
          </mesh>
        </group>
      ))}
    </group>
  );
}


export function UnoModel({ board, running, serialActive }: { board: BoardDef; running: boolean; serialActive: boolean }) {
  const isNano = board.id === 'arduino-nano';
  const texture = useTexture(() => createUnoTexture(isNano ? 'nano' : 'uno'), [isNano]);
  const w = board.dimensions.width;
  const d = board.dimensions.depth;
  const headers = useMemo(() => {
    const groups = new Map<string, Array<{ x: number; z: number }>>();
    for (const pin of board.pins) {
      const key = pin.group ?? 'other';
      const list = groups.get(key) ?? [];
      list.push({ x: pin.anchor.x, z: pin.anchor.z });
      groups.set(key, list);
    }
    return [...groups.entries()].map(([key, pins]) => {
      const xs = pins.map((p) => p.x);
      const z = pins[0]?.z ?? 0;
      return { key, min: Math.min(...xs), max: Math.max(...xs), z, count: pins.length, pins };
    });
  }, [board]);

  return (
    <group>
      <RoundedBox args={[w, 1.6, d]} radius={0.9} smoothness={3} position={[0, -0.8, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={isNano ? '#0d5f53' : '#0b5c3c'} roughness={0.62} metalness={0.06} />
      </RoundedBox>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={texture} roughness={0.7} metalness={0.02} />
      </mesh>

      {/* Furos de montagem com anel metalizado. */}
      {[
        [-w / 2 + 3.6, -d / 2 + 3.6],
        [w / 2 - 3.6, -d / 2 + 3.6],
        [-w / 2 + 3.6, d / 2 - 3.6],
        [w / 2 - 3.6, d / 2 - 3.6],
      ].map(([x, z], index) => (
        <group key={index} position={[x!, 0, z!]}>
          <mesh>
            <cylinderGeometry args={[1.65, 1.65, 1.9, 18]} />
            <meshStandardMaterial color="#08120d" roughness={0.8} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.965, 0]}>
            <torusGeometry args={[1.7, 0.18, 8, 22]} />
            <meshStandardMaterial color="#cbb979" metalness={0.7} roughness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Headers pretos + pinos dourados nas âncoras reais. */}
      {headers.map((header) => {
        if (header.key.startsWith('icsp')) {
          return header.pins.map((pin, index) => (
            <group key={`${header.key}-${index}`} position={[pin.x, 0, pin.z]}>
              <mesh position={[0, 1.15, 0]} castShadow>
                <boxGeometry args={[2.4, 2.3, 2.4]} />
                <meshStandardMaterial color="#15181c" roughness={0.72} />
              </mesh>
              <mesh position={[0, 4.9, 0]} castShadow>
                <cylinderGeometry args={[0.34, 0.34, 7, 8]} />
                <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.32} />
              </mesh>
            </group>
          ));
        }
        const width = header.max - header.min + 2.54;
        const centerX = (header.max + header.min) / 2;
        return (
          <group key={header.key}>
            <mesh position={[centerX, 1.15, header.z]} castShadow>
              <boxGeometry args={[width, 2.3, 2.54]} />
              <meshStandardMaterial color="#15181c" roughness={0.7} />
            </mesh>
            {header.pins.map((pin, index) => (
              <mesh key={index} position={[pin.x, 4.9, pin.z]} castShadow>
                <boxGeometry args={[0.64, 7.2, 0.64]} />
                <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
              </mesh>
            ))}
          </group>
        );
      })}

      {isNano ? (
        <>
          <mesh position={[0, 1.2, -d / 2 + 0.6]} castShadow>
            <boxGeometry args={[7.6, 2.4, 4]} />
            <meshStandardMaterial color={STEEL} metalness={0.75} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.6, d / 2 - 0.9]} castShadow>
            <boxGeometry args={[5, 1.2, 1.2]} />
            <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.4} />
          </mesh>
        </>
      ) : (
        <UnoParts running={running} serialActive={serialActive} />
      )}
    </group>
  );
}

function UnoParts({ running, serialActive }: { running: boolean; serialActive: boolean }) {
  return (
    <group>
      {/* USB-B com língua interna e contatos. */}
      <mesh position={[-27.4, 2.3, 10.2]} castShadow>
        <boxGeometry args={[12, 4.6, 10.4]} />
        <meshStandardMaterial color="#c6cbd1" metalness={0.8} roughness={0.26} />
      </mesh>
      <mesh position={[-33.1, 2.3, 10.2]}>
        <boxGeometry args={[0.7, 3.1, 7.1]} />
        <meshStandardMaterial color="#7f868f" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[-33.05, 2.3, 10.2]}>
        <boxGeometry args={[0.3, 2.1, 6.2]} />
        <meshStandardMaterial color="#1a1d22" roughness={0.8} />
      </mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((offset) => (
        <mesh key={offset} position={[-33.2, 2.3, 10.2 + offset]}>
          <boxGeometry args={[0.14, 1.1, 0.42]} />
          <meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      {/* Jack de alimentação com pino central. */}
      <mesh position={[-26.8, 2.8, -10.4]} castShadow>
        <boxGeometry args={[9.4, 5.6, 12.4]} />
        <meshStandardMaterial color="#14181d" roughness={0.8} />
      </mesh>
      <mesh position={[-31.6, 2.8, -10.4]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2.4, 2.4, 1, 16]} />
        <meshStandardMaterial color="#2b3038" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[-31.9, 2.8, -10.4]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.6, 0.6, 1.4, 12]} />
        <meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
      </mesh>
      {/* ATmega328P DIP */}
      <mesh position={[4, 1.6, 5.2]} castShadow>
        <boxGeometry args={[34.2, 3.1, 7.4]} />
        <meshStandardMaterial color="#15181c" roughness={0.85} />
      </mesh>
      <mesh position={[4, 1.5, 5.2]}>
        <boxGeometry args={[33, 0.35, 6.4]} />
        <meshStandardMaterial color="#232830" roughness={0.9} />
      </mesh>
      <mesh position={[-11.8, 1.6, 5.2]}>
        <cylinderGeometry args={[1.1, 1.1, 3.2, 12]} />
        <meshStandardMaterial color="#0f1216" roughness={0.8} />
      </mesh>
      {/* Regulador, cristal, capacitores */}
      <mesh position={[26.5, 2, 5]} castShadow>
        <boxGeometry args={[9, 4.2, 5.4]} />
        <meshStandardMaterial color="#181d24" roughness={0.8} />
      </mesh>
      <mesh position={[19.4, 1.4, -8.4]}>
        <boxGeometry args={[4.2, 2.8, 7.4]} />
        <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[-13.4, 2.6, -9.8]} castShadow>
        <cylinderGeometry args={[2.5, 2.5, 5.2, 18]} />
        <meshStandardMaterial color="#1b2735" metalness={0.45} roughness={0.4} />
      </mesh>
      <mesh position={[-7.2, 2.6, -9.8]} castShadow>
        <cylinderGeometry args={[2.5, 2.5, 5.2, 18]} />
        <meshStandardMaterial color="#1b2735" metalness={0.45} roughness={0.4} />
      </mesh>
      {/* LEDs de status: ON, L, TX, RX */}
      {[
        { x: 22.2, z: -17.2, on: running, color: '#39d97a' },
        { x: 25.9, z: -17.2, on: running, color: '#f0c244' },
        { x: 29.6, z: -17.2, on: serialActive, color: '#f0c244' },
        { x: 33.2, z: -17.2, on: serialActive, color: '#f0c244' },
      ].map((led, index) => (
        <group key={index} position={[led.x, 0.45, led.z]}>
          <mesh>
            <boxGeometry args={[1.7, 0.9, 1.1]} />
            <meshStandardMaterial color="#e8e6dc" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.58, 0]}>
            <sphereGeometry args={[0.55, 12, 8]} />
            <meshStandardMaterial color={led.on ? led.color : '#5a5f57'} emissive={led.on ? led.color : '#000000'} emissiveIntensity={led.on ? 2.2 : 0} />
          </mesh>
        </group>
      ))}
      {/* Botão de reset */}
      <group position={[-20.8, 0, 5.5]}>
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[5.2, 2.2, 5.2]} />
          <meshStandardMaterial color="#c6cbd1" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 2.5, 0]}>
          <cylinderGeometry args={[1.8, 1.8, 1.2, 16]} />
          <meshStandardMaterial color="#d9dde2" metalness={0.4} roughness={0.38} />
        </mesh>
      </group>
    </group>
  );
}

export function BreadboardModel({ instance, selected }: { instance: ComponentInstance; selected: boolean }) {
  const texture = useTexture(createBreadboardTexture);
  const holes = useMemo(() => {
    const list: Array<[number, number]> = [];
    for (let col = 1; col <= 63; col++) {
      const x = (col - 32) * 2.54;
      for (const z of [-12.7, -10.16, -7.62, -5.08, -2.54, 2.54, 5.08, 7.62, 10.16, 12.7]) list.push([x, z]);
    }
    for (let i = 1; i <= 50; i++) {
      const x = (i - 25.5) * 2.54;
      for (const z of [-20.32, -17.78, 17.78, 20.32]) list.push([x, z]);
    }
    return list;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    if (!ref.current) return;
    const matrix = new THREE.Matrix4();
    holes.forEach(([x, z], index) => {
      matrix.makeTranslation(x, 8.31, z);
      ref.current!.setMatrixAt(index, matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [holes]);

  return (
    <group>
      <RoundedBox args={[165, 8.3, 55]} radius={1.1} smoothness={3} position={[0, 4.15, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#eeece4" roughness={0.72} />
      </RoundedBox>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 8.32, 0]} receiveShadow>
        <planeGeometry args={[165, 55]} />
        <meshStandardMaterial map={texture} roughness={0.85} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, holes.length]} castShadow={false}>
        <cylinderGeometry args={[0.42, 0.42, 0.22, 7]} />
        <meshStandardMaterial color="#2e2d29" roughness={0.9} />
      </instancedMesh>
      {/* Canal central mais profundo */}
      <mesh position={[0, 8.28, 0]}>
        <boxGeometry args={[163, 0.35, 2.1]} />
        <meshStandardMaterial color="#c9c7bd" roughness={0.9} />
      </mesh>
      {selected ? (
        <lineSegments position={[0, 4.6, 0]}>
          <edgesGeometry args={[new THREE.BoxGeometry(168, 10, 58)]} />
          <lineBasicMaterial color="#4f7cff" />
        </lineSegments>
      ) : null}
    </group>
  );
}

export function LedModel({ instance, part, selected, simActive, runtime }: VisualProps) {
  const colorName = String(instance.properties.color ?? 'red');
  const palette = LED_COLORS[colorName] ?? LED_COLORS.red!;
  const brightness = runtime?.type === 'led' ? Math.max(0, Math.min(1.6, runtime.brightness)) : 0;
  const lit = brightness > 0.03;
  const groupRef = useRef<THREE.Group>(null);
  const intensity = Math.min(1.8, brightness);

  return (
    <group ref={groupRef}>
      {selectedEdges(part.dimensions, selected, 0)}
      {/* Terminais */}
      {[-1.27, 1.27].map((x) => (
        <mesh key={x} position={[x, 2.7, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.3, 5.4, 8]} />
          <meshStandardMaterial color={STEEL} metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[-1.27, 0.5, 0.28]}>
        <boxGeometry args={[1.1, 0.7, 0.16]} />
        <meshStandardMaterial color="#7d828a" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Corpo/lente */}
      <mesh position={[0, 6.5, 0]} castShadow>
        <cylinderGeometry args={[2.35, 2.5, 2.4, 26]} />
        <meshPhysicalMaterial
          color={palette.base}
          roughness={0.12}
          transmission={lit ? 0.25 : 0.55}
          thickness={1.2}
          transparent
          opacity={0.92}
          emissive={palette.emissive}
          emissiveIntensity={intensity * 1.6}
          metalness={0.05}
          clearcoat={1}
          clearcoatRoughness={0.1}
        />
      </mesh>
      <mesh position={[0, 7.55, 0]} scale={[1, 0.62, 1]} castShadow>
        <sphereGeometry args={[2.35, 26, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial
          color={palette.base}
          roughness={0.08}
          transmission={lit ? 0.2 : 0.5}
          thickness={1.4}
          transparent
          opacity={0.92}
          emissive={palette.emissive}
          emissiveIntensity={intensity * 1.8}
          clearcoat={1}
          clearcoatRoughness={0.08}
        />
      </mesh>
      {/* Filamento interno */}
      <mesh position={[0, 6.9, 0]}>
        <boxGeometry args={[0.7, 1.6, 0.5]} />
        <meshStandardMaterial color={lit ? palette.glow : '#5a1c16'} emissive={palette.emissive} emissiveIntensity={lit ? intensity * 4 : 0.2} />
      </mesh>
      {lit ? (
        <pointLight position={[0, 8.6, 0]} color={palette.glow} intensity={Math.min(3.2, 0.6 + brightness * 2.6)} distance={34} decay={1.6} />
      ) : null}
      {simActive && runtime?.type === 'led' && runtime.overcurrent ? (
        <mesh position={[0, 11.5, 0]}>
          <octahedronGeometry args={[0.9]} />
          <meshStandardMaterial color="#ffb020" emissive="#ff9d00" emissiveIntensity={1.4} />
        </mesh>
      ) : null}
    </group>
  );
}

export function ResistorModel({ instance, part, selected }: VisualProps) {
  const ohms = Number(instance.properties.resistance ?? 220);
  const bands = useMemo(() => resistorBandColors(ohms), [ohms]);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      {[-1, 1].map((dir) => (
        <mesh key={dir} position={[dir * 5.3, 1.15, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 4.8, 8]} />
          <meshStandardMaterial color={STEEL} metalness={0.85} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 1.15, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.18, 1.18, 6.3, 22]} />
        <meshStandardMaterial color="#d8c6a0" roughness={0.62} />
      </mesh>
      {bands.map((color, index) => (
        <mesh key={index} position={[-1.95 + index * 1.3, 1.15, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.2, 1.2, 0.52, 22]} />
          <meshStandardMaterial color={color} roughness={0.55} />
        </mesh>
      ))}
      <mesh position={[0, 1.15, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.185, 1.185, 3.2, 22, 1, true]} />
        <meshStandardMaterial color="#caa27a" roughness={0.8} transparent opacity={0.16} />
      </mesh>
    </group>
  );
}

export function ButtonModel({ part, selected, runtime, onButton, simActive }: VisualProps) {
  const pressed = runtime?.type === 'button' ? runtime.pressed : false;
  return (
    <group
      onPointerDown={(event) => {
        event.stopPropagation();
        if (simActive) onButton?.(true);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (simActive) onButton?.(false);
      }}
      onPointerOut={() => {
        if (simActive) onButton?.(false);
      }}
    >
      {selectedEdges(part.dimensions, selected, 0)}
      {[
        [-3.25, -2.5],
        [-3.25, 2.5],
        [3.25, -2.5],
        [3.25, 2.5],
      ].map(([x, z]) => (
        <group key={`${x}-${z}`}>
          <mesh position={[x!, 1.9, z!]} castShadow>
            <boxGeometry args={[0.5, 3.8, 0.7]} />
            <meshStandardMaterial color={STEEL} metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[x!, 0.3, z!]} castShadow>
            <boxGeometry args={[1.2, 0.6, 0.8]} />
            <meshStandardMaterial color={STEEL} metalness={0.8} roughness={0.35} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 2.4, 0]} castShadow>
        <boxGeometry args={[6, 2.8, 6]} />
        <meshStandardMaterial color="#181a1e" roughness={0.75} />
      </mesh>
      <mesh position={[0, 4.05, 0]} castShadow>
        <boxGeometry args={[5.2, 0.45, 5.2]} />
        <meshStandardMaterial color="#c9ced4" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 4.75 - (pressed ? 0.85 : 0), 0]} castShadow>
        <cylinderGeometry args={[2.05, 2.15, 1.35, 22]} />
        <meshStandardMaterial color={pressed ? '#0e0f11' : '#24262a'} roughness={0.6} />
      </mesh>
      <mesh position={[0, 5.35 - (pressed ? 0.85 : 0), 0]}>
        <cylinderGeometry args={[1.4, 1.4, 0.2, 22]} />
        <meshStandardMaterial color="#3b3d42" roughness={0.5} />
      </mesh>
      {pressed ? (
        <mesh position={[0, 4.6, 0]} rotation={[0, 0, 0]}>
          <ringGeometry args={[2.2, 2.45, 24]} />
          <meshBasicMaterial color="#4f7cff" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

export function BluetoothModel({ part, selected, runtime }: VisualProps) {
  const bt = runtime?.type === 'bluetooth' ? runtime : undefined;
  const ble = part.id === 'hm-10';
  const label = useModuleLabel(part.id === 'hm-10' ? 'HM-10' : part.id === 'hc-06' ? 'HC-06' : 'HC-05');
  const led = useRef<THREE.MeshStandardMaterial>(null);
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  const canHeight = 5.4;
  const canY = 2.2 + canHeight / 2;

  useFrame(({ clock }) => {
    if (!led.current) return;
    const time = clock.elapsedTime;
    let intensity = 0.08;
    if (bt?.connected) intensity = 2.4;
    else if (bt?.mode === 'at') intensity = Math.sin(time * 9) > 0 ? 2.4 : 0.08;
    else if (bt?.advertising) intensity = Math.sin(time * 2.6) > 0 ? 1.5 : 0.08;
    led.current.emissiveIntensity = intensity;
  });

  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={2.2} color={ble ? '#173f74' : '#1b4f8f'} />
      {/* Antena meandro impressa no PCB, no lado oposto aos pinos. */}
      <group position={[-w / 2 + 3.4, 2.28, -d / 2 + 2.2]}>
        {[0, 1, 2, 3, 4].map((index) => (
          <mesh key={index} position={[index * 1.15, 0, index % 2 === 0 ? 1.4 : -1.4]}>
            <boxGeometry args={[0.34, 0.14, 4.6]} />
            <meshStandardMaterial color="#c9a24a" metalness={0.7} roughness={0.35} />
          </mesh>
        ))}
      </group>
      {ble ? (
        <>
          {/* Módulo BLE: chip CC2541 e cristal, sem shield grande. */}
          <mesh position={[0.4, 3.2, 0.4]} castShadow>
            <boxGeometry args={[8.5, 1.7, 6.5]} />
            <meshStandardMaterial color="#1a1d22" roughness={0.62} />
          </mesh>
          <mesh position={[-5.6, 2.9, -2.2]} castShadow>
            <boxGeometry args={[4.2, 1.2, 2.6]} />
            <meshStandardMaterial color="#c6cbd1" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[5.8, 2.8, -2.4]} castShadow>
            <boxGeometry args={[2.4, 1, 1.6]} />
            <meshStandardMaterial color="#20242b" roughness={0.7} />
          </mesh>
        </>
      ) : (
        <>
          {/* Shield metálico do HC-05/HC-06. */}
          <RoundedBox args={[w * 0.74, canHeight, d * 0.66]} radius={0.45} smoothness={2} position={[0, canY, -0.4]} castShadow>
            <meshStandardMaterial color="#c3c9d1" metalness={0.82} roughness={0.26} />
          </RoundedBox>
          <mesh position={[0, canY, -0.4]}>
            <boxGeometry args={[w * 0.69, canHeight - 0.5, d * 0.6]} />
            <meshStandardMaterial color="#9aa1aa" metalness={0.65} roughness={0.36} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * w * 0.34, canY, -0.4]} castShadow>
              <boxGeometry args={[0.35, canHeight - 0.4, d * 0.62]} />
              <meshStandardMaterial color="#e0e5eb" metalness={0.75} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, canY + canHeight / 2 + 0.02, -0.4]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w * 0.56, d * 0.4]} />
            <meshStandardMaterial map={label} roughness={0.5} metalness={0.15} transparent />
          </mesh>
        </>
      )}
      {/* LED de estado: sólido conectado, pisca anunciando, rápido em AT. */}
      <mesh position={[w / 2 - 3.4, 2.55, d / 2 - 2.6]}>
        <boxGeometry args={[1.5, 0.7, 1]} />
        <meshStandardMaterial color="#e8e6dc" roughness={0.5} />
      </mesh>
      <mesh position={[w / 2 - 3.4, 3.02, d / 2 - 2.6]}>
        <sphereGeometry args={[0.48, 12, 8]} />
        <meshStandardMaterial ref={led} color={ble ? '#3f7bff' : '#ff3b30'} emissive={ble ? '#3f7bff' : '#ff3b30'} emissiveIntensity={0.08} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}

function Nrf24Model({ part, selected }: VisualProps) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={1.4} color="#1b5f3f" />
      {/* Antena L invertida em cobre. */}
      <group position={[0, 1.5, -d / 2 + 3]}>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.5, 0.12, 14]} />
          <meshStandardMaterial color="#d0a24c" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[-4, 0, -7]}>
          <boxGeometry args={[8.5, 0.12, 0.5]} />
          <meshStandardMaterial color="#d0a24c" metalness={0.75} roughness={0.3} />
        </mesh>
      </group>
      <mesh position={[0, 2.05, 2]} castShadow>
        <boxGeometry args={[6.5, 1.1, 5]} />
        <meshStandardMaterial color="#15181c" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.95, -4.2]}>
        <boxGeometry args={[4, 0.7, 2]} />
        <meshStandardMaterial color="#b9bfc7" metalness={0.65} roughness={0.32} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}

function Rc522Model({ part, selected }: VisualProps) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  const coils = [0, 1, 2].map((index) => {
    const cw = w * 0.78 - index * 5;
    const cd = d * 0.6 - index * 3.4;
    const y = 2.5 + index * 0.14;
    return (
      <group key={index}>
        <mesh position={[0, y, -cd / 2]}>
          <boxGeometry args={[cw, 0.28, 0.7]} />
          <meshStandardMaterial color="#b06a35" metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[0, y, cd / 2]}>
          <boxGeometry args={[cw, 0.28, 0.7]} />
          <meshStandardMaterial color="#b06a35" metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[-cw / 2, y, 0]}>
          <boxGeometry args={[0.7, 0.28, cd]} />
          <meshStandardMaterial color="#b06a35" metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[cw / 2, y, 0]}>
          <boxGeometry args={[0.7, 0.28, cd]} />
          <meshStandardMaterial color="#b06a35" metalness={0.55} roughness={0.4} />
        </mesh>
      </group>
    );
  });
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={2.2} color="#1f4f8f" />
      {coils}
      <mesh position={[0, 3.4, 2]} castShadow>
        <boxGeometry args={[6.5, 1.4, 6]} />
        <meshStandardMaterial color="#15181c" roughness={0.7} />
      </mesh>
      <mesh position={[-8, 3, 2]} castShadow>
        <boxGeometry args={[4.4, 1.2, 2.4]} />
        <meshStandardMaterial color="#c6cbd1" metalness={0.7} roughness={0.3} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}

function GpsModel({ part, selected }: VisualProps) {
  const d = part.dimensions.depth;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={2} color="#1f3f7f" />
      {/* Patch de cerâmica com plano de terra e eixo de referência. */}
      <mesh position={[0, 4.2, -1.4]} castShadow>
        <boxGeometry args={[14, 3, 14]} />
        <meshStandardMaterial color="#d6d8d2" roughness={0.55} />
      </mesh>
      <mesh position={[0, 5.75, -1.4]}>
        <boxGeometry args={[9.5, 0.16, 9.5]} />
        <meshStandardMaterial color="#b9bdb6" roughness={0.6} metalness={0.15} />
      </mesh>
      <mesh position={[0, 5.86, -1.4]}>
        <boxGeometry args={[0.35, 0.1, 4]} />
        <meshStandardMaterial color="#8f948c" roughness={0.7} />
      </mesh>
      <mesh position={[0, 3.1, d / 2 - 5]} castShadow>
        <boxGeometry args={[9, 2.2, 6]} />
        <meshStandardMaterial color="#c3c9d1" metalness={0.8} roughness={0.28} />
      </mesh>
      <mesh position={[-8, 3, -d / 2 + 3]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[2.2, 2.2, 1.4, 18]} />
        <meshStandardMaterial color="#c6cbd1" metalness={0.65} roughness={0.35} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}

function LoraModel({ part, selected }: VisualProps) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  const spring = useMemo(() => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      points.push(new THREE.Vector3(Math.cos(t * Math.PI * 9) * 2.1, 3.2 + t * 15, Math.sin(t * Math.PI * 9) * 2.1));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 90, 0.32, 6, false);
  }, []);
  useEffect(() => () => spring.dispose(), [spring]);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={1.6} color="#1f3f7f" />
      <mesh position={[0, 2.2, 1.5]} castShadow>
        <boxGeometry args={[7, 1.2, 7]} />
        <meshStandardMaterial color="#15181c" roughness={0.7} />
      </mesh>
      {/* Conector SMA e mola de antena 433 MHz. */}
      <group position={[w / 2 - 3.4, 2.6, -d / 2 + 3]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[2.1, 2.1, 3, 16]} />
          <meshStandardMaterial color="#c9ced5" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[2.4, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.7, 0.7, 1.6, 10]} />
          <meshStandardMaterial color="#d8b25e" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh geometry={spring} position={[2.6, 0.4, 0]} />
      </group>
      <ModulePins part={part} />
    </group>
  );
}

function DhtModel({ part, selected }: VisualProps) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  const body = Math.max(9, part.dimensions.height * 0.8);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={1.8} color={part.id === 'dht11' ? '#1f4f8f' : '#e9e9e1'} />
      <RoundedBox args={[w * 0.82, body, d * 0.66]} radius={1.2} smoothness={3} position={[0, 1.8 + body / 2, -1]} castShadow>
        <meshStandardMaterial color={part.id === 'dht11' ? '#2a6bb5' : '#f2f0e7'} roughness={0.62} />
      </RoundedBox>
      {Array.from({ length: 4 }).map((_, index) => (
        <mesh key={index} position={[0, 2.7 + index * 2.1, d * 0.33 - 1.1]}>
          <boxGeometry args={[w * 0.52, 0.55, 0.24]} />
          <meshStandardMaterial color="#3a3d3a" roughness={0.8} />
        </mesh>
      ))}
      <ModulePins part={part} />
    </group>
  );
}

function LdrModel({ part, selected }: VisualProps) {
  const radius = Math.min(part.dimensions.width, part.dimensions.depth) * 0.42;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 1.4, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[radius, radius, 2.2, 26]} />
        <meshStandardMaterial color="#f0e6cf" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.82, radius * 0.82, 0.14, 26]} />
        <meshStandardMaterial color="#c98b3a" roughness={0.42} metalness={0.2} />
      </mesh>
      {/* Serpentina fotossensível. */}
      {Array.from({ length: 5 }).map((_, index) => (
        <mesh key={index} position={[-radius * 0.55 + index * radius * 0.28, 2.66, 0]}>
          <boxGeometry args={[0.36, 0.1, radius * 1.2]} />
          <meshStandardMaterial color="#6b3d16" roughness={0.5} />
        </mesh>
      ))}
      {[-1.7, 1.7].map((x) => (
        <mesh key={x} position={[x, 1.2, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 4.2, 8]} />
          <meshStandardMaterial color={STEEL} metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function GasSensorModel({ part, selected }: VisualProps) {
  const radius = Math.min(part.dimensions.width, part.dimensions.depth) * 0.34;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={1.8} color="#1b4f8f" />
      <mesh position={[0, 3.4 + radius, 0]} castShadow>
        <cylinderGeometry args={[radius, radius, radius * 1.5, 24]} />
        <meshStandardMaterial color="#c9ccd1" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 3.4 + radius * 1.55, 0]}>
        <cylinderGeometry args={[radius * 0.92, radius * 0.92, 0.35, 24]} />
        <meshStandardMaterial color="#7d8288" metalness={0.6} roughness={0.5} />
      </mesh>
      {Array.from({ length: 12 }).map((_, index) => {
        const angle = (index / 12) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * radius * 0.55, 3.4 + radius * 1.74, Math.sin(angle) * radius * 0.55]}>
            <boxGeometry args={[0.5, 0.12, 0.5]} />
            <meshStandardMaterial color="#4a4f55" roughness={0.7} />
          </mesh>
        );
      })}
      {Array.from({ length: 6 }).map((_, index) => {
        const angle = (index / 6) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * radius * 0.6, 2.4, Math.sin(angle) * radius * 0.6]}>
            <cylinderGeometry args={[0.22, 0.22, 2.4, 7]} />
            <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

function PowerModuleModel({ part, selected }: VisualProps) {
  const w = part.dimensions.width;
  const d = part.dimensions.depth;
  if (part.id === 'lm7805' || part.id === 'lm317') {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <PcbBase part={part} thickness={1.8} color="#1b5f3f" />
        <mesh position={[0, 6, 0]} castShadow>
          <boxGeometry args={[10, 8, 4.2]} />
          <meshStandardMaterial color="#15181c" roughness={0.62} />
        </mesh>
        <mesh position={[0, 8.5, -2.4]} castShadow>
          <boxGeometry args={[9, 5.4, 0.9]} />
          <meshStandardMaterial color="#b9bfc7" metalness={0.8} roughness={0.28} />
        </mesh>
        {[-3.4, 0, 3.4].map((x) => (
          <mesh key={x} position={[x, 1.9, 4]}>
            <boxGeometry args={[0.8, 1.8, 0.8]} />
            <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
          </mesh>
        ))}
        <ModulePins part={part} />
      </group>
    );
  }
  if (part.id === 'buck-converter') {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <PcbBase part={part} thickness={1.8} color="#1b4f8f" />
        <mesh position={[-w * 0.18, 3.4, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[4.4, 1.7, 12, 28]} />
          <meshStandardMaterial color="#3a3f47" roughness={0.5} metalness={0.3} />
        </mesh>
        <mesh position={[w * 0.22, 3.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[1.9, 1.9, 1.6, 18]} />
          <meshStandardMaterial color="#2c5fa8" roughness={0.5} />
        </mesh>
        <mesh position={[w * 0.36, 2.8, d * 0.28]}>
          <boxGeometry args={[2.2, 1.2, 1.6]} />
          <meshStandardMaterial color="#ff3b30" emissive="#ff3b30" emissiveIntensity={0.8} />
        </mesh>
        <ModulePins part={part} />
      </group>
    );
  }
  if (part.id === 'tp4056') {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <PcbBase part={part} thickness={1.5} color="#1f4f8f" />
        <RoundedBox args={[9, 2.6, 6]} radius={0.6} smoothness={2} position={[0, 2.8, d / 2 - 2.2]} castShadow>
          <meshStandardMaterial color="#c6cbd1" metalness={0.8} roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 3, -1.4]} castShadow>
          <boxGeometry args={[6.5, 1.2, 5]} />
          <meshStandardMaterial color="#15181c" roughness={0.68} />
        </mesh>
        {[-4, 4].map((x, index) => (
          <mesh key={x} position={[x, 3.1, -d / 2 + 3]}>
            <boxGeometry args={[2.2, 1, 1.4]} />
            <meshStandardMaterial color={index === 0 ? '#ff3b30' : '#3b82f6'} emissive={index === 0 ? '#ff3b30' : '#3b82f6'} emissiveIntensity={0.7} />
          </mesh>
        ))}
        <ModulePins part={part} />
      </group>
    );
  }
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={1.8} />
      <mesh position={[0, 3.4, 0]} castShadow>
        <boxGeometry args={[w * 0.6, 2.6, d * 0.5]} />
        <meshStandardMaterial color="#15181c" roughness={0.7} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}


export function ModuleModel(props: VisualProps) {
  const { instance, part, selected, runtime } = props;

  if (part.simulationModel === 'bluetooth-classic' || part.simulationModel === 'bluetooth-ble') {
    return <BluetoothModel {...props} />;
  }
  if (part.id === 'nrf24l01') return <Nrf24Model {...props} />;
  if (part.id === 'rc522') return <Rc522Model {...props} />;
  if (part.id === 'gps-neo6m') return <GpsModel {...props} />;
  if (part.id === 'lora-sx1278') return <LoraModel {...props} />;
  if (part.id === 'dht11' || part.id === 'dht22') return <DhtModel {...props} />;
  if (part.id === 'ldr') return <LdrModel {...props} />;
  if (part.id === 'mq-2') return <GasSensorModel {...props} />;
  if (part.id === 'lm7805' || part.id === 'lm317' || part.id === 'buck-converter' || part.id === 'tp4056') {
    return <PowerModuleModel {...props} />;
  }

  if (part.id === 'servo-sg90' || part.id === 'servo-mg996r') {
    const angle = runtime?.type === 'servo' ? runtime.angle : Number(instance.properties.angle ?? 0);
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <RoundedBox args={[part.dimensions.width, 15, part.dimensions.depth]} radius={1} smoothness={3} position={[0, 8, 0]} castShadow>
          <meshStandardMaterial color="#2457c5" roughness={0.5} />
        </RoundedBox>
        <mesh position={[0, 15.6, 0]} castShadow>
          <cylinderGeometry args={[3.4, 3.4, 1, 20]} />
          <meshStandardMaterial color="#dfe3e9" metalness={0.4} roughness={0.35} />
        </mesh>
        <group position={[0, 16.4, 0]} rotation={[0, THREE.MathUtils.degToRad(angle - 90), 0]}>
          <mesh position={[5.2, 0, 0]} castShadow>
            <boxGeometry args={[10.4, 1.2, 2]} />
            <meshStandardMaterial color="#eceef2" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.7, 0]}>
            <cylinderGeometry args={[1.6, 1.6, 1.6, 16]} />
            <meshStandardMaterial color="#f4f5f7" metalness={0.3} roughness={0.4} />
          </mesh>
        </group>
        <mesh position={[11, 4, 0]}>
          <boxGeometry args={[1.4, 3.2, 3]} />
          <meshStandardMaterial color="#1a1f27" roughness={0.7} />
        </mesh>
      </group>
    );
  }

  if (part.id === 'hcsr04') {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <mesh position={[0, 1, 0]} castShadow>
          <boxGeometry args={[45, 1.8, 20]} />
          <meshStandardMaterial color="#136b45" roughness={0.6} />
        </mesh>
        {[-11, 11].map((x) => (
          <group key={x} position={[x, 3.5, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[7.2, 7.2, 4.6, 26]} />
              <meshStandardMaterial color="#c3c8cf" metalness={0.85} roughness={0.28} />
            </mesh>
            <mesh position={[0, 2.35, 0]}>
              <cylinderGeometry args={[6.4, 6.4, 0.2, 26]} />
              <meshStandardMaterial color="#6e747c" metalness={0.5} roughness={0.4} />
            </mesh>
          </group>
        ))}
        {[-6.35, -3.81, 0, 3.81].map((x) => (
          <mesh key={x} position={[x, 2.2, 10]} castShadow>
            <boxGeometry args={[0.64, 2.4, 0.64]} />
            <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
          </mesh>
        ))}
      </group>
    );
  }

  if (part.id === 'lcd-1602' || part.id === 'lcd-2004') {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <mesh position={[0, 5, 0]} castShadow>
          <boxGeometry args={[part.dimensions.width, 10, part.dimensions.depth]} />
          <meshStandardMaterial color="#0d5a3c" roughness={0.55} />
        </mesh>
        <mesh position={[0, 10.12, -1]}>
          <boxGeometry args={[part.dimensions.width - 14, 0.2, part.dimensions.depth - 14]} />
          <meshStandardMaterial color="#0b2b22" roughness={0.35} emissive="#0b3a2c" emissiveIntensity={0.4} />
        </mesh>
        <mesh position={[0, 10.3, -1]}>
          <boxGeometry args={[part.dimensions.width - 18, 0.1, part.dimensions.depth - 18]} />
          <meshStandardMaterial color="#124f3a" roughness={0.3} />
        </mesh>
        {Array.from({ length: 16 }).map((_, i) => (
          <mesh key={i} position={[-part.dimensions.width / 2 + 6 + i * ((part.dimensions.width - 12) / 15), 2, part.dimensions.depth / 2 - 1]}>
            <boxGeometry args={[0.64, 1.6, 0.64]} />
            <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.3} />
          </mesh>
        ))}
      </group>
    );
  }

  if (part.id.includes('esp32')) {
    return (
      <group>
        {selectedEdges(part.dimensions, selected, 0)}
        <mesh position={[0, 1, 0]} castShadow>
          <boxGeometry args={[part.dimensions.width, 1.8, part.dimensions.depth]} />
          <meshStandardMaterial color="#15181d" roughness={0.6} />
        </mesh>
        <mesh position={[0, 3.4, -2]} castShadow>
          <boxGeometry args={[18, 3, 12]} />
          <meshStandardMaterial color="#b9bfc7" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[-part.dimensions.width / 2 + 2, 2.2, 0]}>
          <boxGeometry args={[3, 1.2, 6]} />
          <meshStandardMaterial color="#c6cbd1" metalness={0.6} roughness={0.35} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * (part.dimensions.width / 2 - 1), 2.6, 0]}>
            <boxGeometry args={[1.6, 2.2, part.dimensions.depth - 3]} />
            <meshStandardMaterial color="#1a1d22" roughness={0.7} />
          </mesh>
        ))}
      </group>
    );
  }

  const body = Math.max(2.4, part.dimensions.height);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <PcbBase part={part} thickness={Math.min(2.4, body)} />
      {/* CIs e passivos genéricos: dão leitura de módulo real sem inventar função. */}
      <mesh position={[0, body + 0.75, -part.dimensions.depth * 0.08]} castShadow>
        <boxGeometry args={[Math.min(9, part.dimensions.width * 0.36), 1.5, Math.min(7, part.dimensions.depth * 0.34)]} />
        <meshStandardMaterial color="#15181c" roughness={0.68} />
      </mesh>
      <mesh position={[-part.dimensions.width * 0.28, body + 0.5, part.dimensions.depth * 0.18]}>
        <boxGeometry args={[2.6, 1, 1.8]} />
        <meshStandardMaterial color="#20242b" roughness={0.7} />
      </mesh>
      <mesh position={[part.dimensions.width * 0.26, body + 0.45, part.dimensions.depth * 0.2]}>
        <boxGeometry args={[1.6, 0.8, 3.2]} />
        <meshStandardMaterial color="#b9bfc7" metalness={0.55} roughness={0.4} />
      </mesh>
      <mesh position={[part.dimensions.width * 0.34, body + 0.5, -part.dimensions.depth * 0.24]}>
        <sphereGeometry args={[0.55, 12, 8]} />
        <meshStandardMaterial color="#3fbf6a" emissive="#2a9a50" emissiveIntensity={0.45} />
      </mesh>
      <ModulePins part={part} />
    </group>
  );
}

/* -------------------------- novos dispositivos -------------------------- */

const channelColor = (channels: { r: number; g: number; b: number }) =>
  new THREE.Color(Math.min(1, channels.r), Math.min(1, channels.g), Math.min(1, channels.b));

export function RgbLedModel({ part, selected, runtime }: VisualProps) {
  const channels = runtime?.type === 'rgb-led' ? runtime.channels : { r: 0, g: 0, b: 0 };
  const color = channelColor(channels);
  const intensity = Math.max(channels.r, channels.g, channels.b);
  const lit = intensity > 0.04;

  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      {[-1.9, -0.63, 0.63, 1.9].map((x) => (
        <mesh key={x} position={[x, 2.7, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.3, 5.4, 8]} />
          <meshStandardMaterial color={STEEL} metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 6.4, 0]} castShadow>
        <cylinderGeometry args={[2.35, 2.5, 2.6, 26]} />
        <meshPhysicalMaterial
          color={lit ? color : '#e2e4e6'}
          roughness={0.12}
          transmission={lit ? 0.3 : 0.55}
          thickness={1.2}
          transparent
          opacity={0.92}
          emissive={lit ? color : '#000000'}
          emissiveIntensity={Math.min(1.8, intensity * 1.7)}
          clearcoat={1}
          clearcoatRoughness={0.1}
        />
      </mesh>
      <mesh position={[0, 7.55, 0]} scale={[1, 0.62, 1]} castShadow>
        <sphereGeometry args={[2.35, 26, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial
          color={lit ? color : '#eceff1'}
          roughness={0.08}
          transmission={lit ? 0.22 : 0.5}
          thickness={1.4}
          transparent
          opacity={0.92}
          emissive={lit ? color : '#000000'}
          emissiveIntensity={Math.min(1.8, intensity * 2)}
          clearcoat={1}
          clearcoatRoughness={0.08}
        />
      </mesh>
      {/* Três pastilhas internas, uma por canal. */}
      {[
        { x: -1.1, channel: channels.r, fallback: '#ff3b30' },
        { x: 0, channel: channels.g, fallback: '#2fbf4a' },
        { x: 1.1, channel: channels.b, fallback: '#2f6bff' },
      ].map((item, index) => (
        <mesh key={index} position={[item.x, 6.7, 0.6]}>
          <boxGeometry args={[0.7, 1.2, 0.3]} />
          <meshStandardMaterial
            color={item.channel > 0.04 ? item.fallback : '#3a3f45'}
            emissive={item.channel > 0.04 ? item.fallback : '#000000'}
            emissiveIntensity={item.channel > 0.04 ? 2 + Math.min(1.6, item.channel) * 1.5 : 0}
          />
        </mesh>
      ))}
      {lit ? <pointLight position={[0, 8.8, 0]} color={color} intensity={Math.min(3, 0.4 + intensity * 2.4)} distance={32} decay={1.6} /> : null}
    </group>
  );
}

export function SevenSegmentModel({ part, selected, runtime }: VisualProps) {
  const active = new Set(runtime?.type === 'seven-segment' ? runtime.segments : []);
  const body = 6;
  const y = body + 0.35;
  const segment = (id: string, width: number, depth: number, x: number, z: number) => (
    <mesh key={id} position={[x, y, z]}>
      <boxGeometry args={[width, 0.5, depth]} />
      <meshStandardMaterial
        color={active.has(id) ? '#8a2018' : '#241110'}
        emissive={active.has(id) ? '#ff4a38' : '#000000'}
        emissiveIntensity={active.has(id) ? 2.8 : 0}
        roughness={0.35}
      />
    </mesh>
  );
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, body / 2, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, body, part.dimensions.depth]} />
        <meshStandardMaterial color="#15171c" roughness={0.6} />
      </mesh>
      {segment('a', 10, 1.6, -1, -4.6)}
      {segment('g', 10, 1.6, -1, 0)}
      {segment('d', 10, 1.6, -1, 4.6)}
      {segment('f', 1.6, 4.4, -6.1, -2.3)}
      {segment('b', 1.6, 4.4, 4.1, -2.3)}
      {segment('e', 1.6, 4.4, -6.1, 2.3)}
      {segment('c', 1.6, 4.4, 4.1, 2.3)}
      {segment('dp', 1.4, 1.4, 7.9, 4.6)}
      {active.size ? <pointLight position={[0, y + 2.2, 0]} color="#ff4a38" intensity={0.5} distance={18} decay={1.8} /> : null}
    </group>
  );
}

export function TrafficLightModel({ part, selected, runtime }: VisualProps) {
  const channels = runtime?.type === 'traffic-light' ? runtime.channels : { r: 0, g: 0, b: 0 };
  const body = Math.max(8, part.dimensions.height);
  const lenses = [
    { key: 'r', z: -19, color: '#e5443b', level: channels.r },
    { key: 'y', z: 0, color: '#e5b93b', level: channels.b },
    { key: 'g', z: 19, color: '#3fb56a', level: channels.g },
  ] as const;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, body / 2, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, body, part.dimensions.depth]} />
        <meshStandardMaterial color="#16181d" roughness={0.55} />
      </mesh>
      {lenses.map((lens) => (
        <group key={lens.key} position={[0, body + 0.3, lens.z]}>
          <mesh>
            <cylinderGeometry args={[8, 8, 1.6, 24]} />
            <meshStandardMaterial
              color={lens.color}
              emissive={lens.color}
              emissiveIntensity={0.12 + lens.level * 2.2}
              roughness={0.2}
              transparent
              opacity={0.94}
            />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[8.8, 8.8, 0.5, 24]} />
            <meshStandardMaterial color="#0e1013" roughness={0.7} />
          </mesh>
          {lens.level > 0.04 ? <pointLight position={[0, 5, 0]} color={lens.color} intensity={Math.min(2.4, 0.3 + lens.level * 1.8)} distance={30} decay={1.6} /> : null}
        </group>
      ))}
    </group>
  );
}

export function RelayModel({ part, selected, runtime }: VisualProps) {
  const energized = runtime?.type === 'relay' ? runtime.energized : false;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 1.6, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, 3.2, part.dimensions.depth]} />
        <meshStandardMaterial color="#174a8a" roughness={0.55} />
      </mesh>
      {/* Relé azul */}
      <mesh position={[-3, 12, -1]} castShadow>
        <boxGeometry args={[23, 17, 18]} />
        <meshStandardMaterial color="#1c4f9c" roughness={0.42} />
      </mesh>
      <mesh position={[-3, 20.7, -1]}>
        <boxGeometry args={[18, 0.6, 13]} />
        <meshStandardMaterial color="#d7dde5" roughness={0.5} />
      </mesh>
      {/* Bornes verdes */}
      {[-16, 14].map((x) => (
        <mesh key={x} position={[x, 5.4, 10]} castShadow>
          <boxGeometry args={[8, 6, 7]} />
          <meshStandardMaterial color="#1f8a4c" roughness={0.6} />
        </mesh>
      ))}
      {/* LED indicador */}
      <mesh position={[17, 3.6, -8]}>
        <cylinderGeometry args={[1, 1, 0.9, 14]} />
        <meshStandardMaterial color={energized ? '#ff4a38' : '#4a1a16'} emissive={energized ? '#ff3322' : '#000000'} emissiveIntensity={energized ? 2.4 : 0} />
      </mesh>
      {/* Pinos de controle */}
      {[-15.24, -12.7, -10.16].map((x) => (
        <mesh key={x} position={[x, 2.2, 13.5]} castShadow>
          <boxGeometry args={[0.64, 2.4, 0.64]} />
          <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

export function PirModel({ part, selected, runtime }: VisualProps) {
  const motion = runtime?.type === 'pir' ? runtime.motion : false;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 1.4, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, 2.8, part.dimensions.depth]} />
        <meshStandardMaterial color="#137a4e" roughness={0.55} />
      </mesh>
      <mesh position={[0, 3, 0]} castShadow>
        <cylinderGeometry args={[12.5, 12.5, 1.2, 28]} />
        <meshStandardMaterial color="#f0f0e8" roughness={0.5} />
      </mesh>
      <mesh position={[0, 8.4, 0]} scale={[1, 0.72, 1]} castShadow>
        <sphereGeometry args={[12.2, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#f4f4ec" roughness={0.35} transmission={0.35} thickness={1.5} transparent opacity={0.96} />
      </mesh>
      {/* Fresnel: meridianos discretos */}
      {[0.35, 0.6, 0.82].map((r) => (
        <mesh key={r} position={[0, 8.4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.72, 1]}>
          <torusGeometry args={[12.25 * r, 0.16, 6, 40]} />
          <meshStandardMaterial color="#c8c8be" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 10.5, 0]}>
        <sphereGeometry args={[2.2, 14, 10]} />
        <meshStandardMaterial color={motion ? '#ff4a38' : '#3a3f45'} emissive={motion ? '#ff3322' : '#000000'} emissiveIntensity={motion ? 1.8 : 0} />
      </mesh>
    </group>
  );
}

export function AnalogSensorModel({ part, selected, runtime }: VisualProps) {
  const isFlame = part.category === 'sensors' && part.id === 'flame-sensor';
  const level = runtime?.type === 'analog-sensor' ? runtime.value : 0;
  const body = Math.max(3, part.dimensions.height);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, body / 2, isFlame ? 0 : -part.dimensions.depth / 2 + 7]} castShadow>
        <boxGeometry args={[part.dimensions.width, body, isFlame ? part.dimensions.depth : 14]} />
        <meshStandardMaterial color="#1b4f8f" roughness={0.55} />
      </mesh>
      {isFlame ? (
        <group position={[0, body + 3.4, 2]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[2.2, 2.2, 4, 16]} />
            <meshStandardMaterial color="#20242b" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 2.2]}>
            <sphereGeometry args={[2.1, 16, 12]} />
            <meshStandardMaterial
              color={level > 0 ? '#7a1a12' : '#3a1410'}
              emissive={level > 0 ? '#ff5522' : '#000000'}
              emissiveIntensity={level > 0 ? 0.6 + (level / 100) * 2.4 : 0}
            />
          </mesh>
        </group>
      ) : (
        <group>
          {[-7, 7].map((x) => (
            <group key={x}>
              <mesh position={[x, body / 2, part.dimensions.depth / 2 - 26]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.9, 0.9, 44, 8]} />
                <meshStandardMaterial color="#c9cdd2" metalness={0.75} roughness={0.3} />
              </mesh>
              <mesh position={[x, body / 2, part.dimensions.depth / 2 - 4]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.9, 0.9, 4, 8]} />
                <meshStandardMaterial color="#9aa0a6" metalness={0.7} roughness={0.35} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, body + 1.4, -part.dimensions.depth / 2 + 5]}>
            <boxGeometry args={[8, 2.4, 3]} />
            <meshStandardMaterial color="#1a1f27" roughness={0.7} />
          </mesh>
          <mesh position={[0, body + 0.9, -part.dimensions.depth / 2 + 2] }>
            <boxGeometry args={[10, 1.4, 1]} />
            <meshStandardMaterial color="#2f8f5f" roughness={0.6} />
          </mesh>
        </group>
      )}
      {isFlame ? (
        <mesh position={[0, body + 1, -part.dimensions.depth / 2 + 4]}>
          <boxGeometry args={[8, 2.4, 2]} />
          <meshStandardMaterial color="#1a1f27" roughness={0.7} />
        </mesh>
      ) : null}
    </group>
  );
}

export function JoystickModel({ part, selected, runtime, onInput, simActive }: VisualProps) {
  const x = runtime?.type === 'joystick' ? runtime.x : 50;
  const y = runtime?.type === 'joystick' ? runtime.y : 50;
  const pressed = runtime?.type === 'joystick' ? runtime.pressed : false;
  const tiltX = ((x - 50) / 50) * 0.42;
  const tiltZ = ((y - 50) / 50) * -0.42;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 1.6, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, 3.2, part.dimensions.depth]} />
        <meshStandardMaterial color="#1b4f8f" roughness={0.55} />
      </mesh>
      <mesh position={[0, 4.6, 0]} castShadow>
        <cylinderGeometry args={[8.4, 8.8, 3, 22]} />
        <meshStandardMaterial color="#1a1e24" roughness={0.5} />
      </mesh>
      <group position={[0, 5.8, 0]} rotation={[tiltZ, 0, tiltX]}>
        <mesh position={[0, 5.6, 0]} castShadow>
          <cylinderGeometry args={[2.2, 2.6, 11.2, 16]} />
          <meshStandardMaterial color="#20242b" roughness={0.45} />
        </mesh>
        <mesh position={[0, 11.4, 0]} castShadow>
          <sphereGeometry args={[4.4, 20, 14]} />
          <meshStandardMaterial color={pressed ? '#3a4250' : '#272d36'} roughness={0.42} />
        </mesh>
      </group>
      {simActive ? (
        <mesh
          position={[0, 12, 0]}
          onPointerDown={(event) => {
            event.stopPropagation();
            onInput?.('pressed', true);
          }}
          onPointerUp={() => onInput?.('pressed', false)}
          onPointerOut={() => onInput?.('pressed', false)}
        >
          <sphereGeometry args={[7, 12, 10]} />
          <meshBasicMaterial transparent opacity={0} />
        </mesh>
      ) : null}
    </group>
  );
}

export function KeypadModel({ part, selected, runtime, onInput, simActive }: VisualProps) {
  const activeKey = runtime?.type === 'keypad' ? runtime.key : null;
  const keys = [
    ['1', '2', '3', 'A'],
    ['4', '5', '6', 'B'],
    ['7', '8', '9', 'C'],
    ['*', '0', '#', 'D'],
  ];
  const spacingX = (part.dimensions.width - 10) / 3;
  const spacingZ = (part.dimensions.depth - 10) / 3;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 1.1, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, 2.2, part.dimensions.depth]} />
        <meshStandardMaterial color="#1b1b1b" roughness={0.7} />
      </mesh>
      {keys.flatMap((row, rowIndex) =>
        row.map((key, colIndex) => {
          const active = activeKey === key;
          return (
            <group
              key={key}
              position={[
                -part.dimensions.width / 2 + 5 + colIndex * spacingX,
                2.4,
                -part.dimensions.depth / 2 + 5 + rowIndex * spacingZ,
              ]}
              onPointerDown={(event) => {
                if (!simActive) return;
                event.stopPropagation();
                onInput?.('key', key);
              }}
              onPointerUp={(event) => {
                if (!simActive) return;
                event.stopPropagation();
                onInput?.('key', '');
              }}
              onPointerOut={() => {
                if (!simActive) return;
                onInput?.('key', '');
              }}
            >
              <mesh castShadow position={[0, active ? -0.35 : 0, 0]}>
                <boxGeometry args={[13, 2.2, 13]} />
                <meshStandardMaterial color={active ? '#e8e2d2' : '#d8d2c2'} roughness={0.55} />
              </mesh>
              <mesh position={[0, active ? 0.9 : 1.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[8, 8]} />
                <meshStandardMaterial color={active ? '#242424' : '#3a3a3a'} roughness={0.8} />
              </mesh>
            </group>
          );
        }),
      )}
      <mesh position={[0, 2.3, part.dimensions.depth / 2 - 4]}>
        <boxGeometry args={[part.dimensions.width - 8, 0.4, 3]} />
        <meshStandardMaterial color="#33362f" roughness={0.7} />
      </mesh>
      {simActive ? <pointLight position={[0, 5, 0]} color="#ffe9a8" intensity={0.35} distance={26} decay={2} /> : null}
    </group>
  );
}

export function RotaryEncoderModel({ part, selected, runtime, onInput, simActive }: VisualProps) {
  const phase = runtime?.type === 'rotary-encoder' ? runtime.phase : 0;
  const pressed = runtime?.type === 'rotary-encoder' ? runtime.pressed : false;
  const rotation = (phase * Math.PI) / 2;
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 2.4, 0]} castShadow>
        <boxGeometry args={[part.dimensions.width, 4.8, part.dimensions.depth]} />
        <meshStandardMaterial color="#1c3f5e" roughness={0.55} />
      </mesh>
      <mesh position={[0, 5.2, 0]} castShadow>
        <cylinderGeometry args={[3.4, 3.4, 2.2, 18]} />
        <meshStandardMaterial color="#b9bfc7" metalness={0.8} roughness={0.3} />
      </mesh>
      <group position={[0, pressed ? 7 : 7.4, 0]} rotation={[0, rotation, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[4.6, 4.6, 4.4, 18]} />
          <meshStandardMaterial color="#22262e" roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.4, 0]}>
          <boxGeometry args={[1.6, 1.2, 7]} />
          <meshStandardMaterial color="#2e333c" roughness={0.5} />
        </mesh>
      </group>
      {simActive ? (
        <mesh
          position={[0, 9.6, 0]}
          onPointerDown={(event) => {
            event.stopPropagation();
            onInput?.('pressed', true);
          }}
          onPointerUp={() => onInput?.('pressed', false)}
          onPointerOut={() => onInput?.('pressed', false)}
        >
          <cylinderGeometry args={[6, 6, 6, 12]} />
          <meshBasicMaterial transparent opacity={0} />
        </mesh>
      ) : null}
    </group>
  );
}

export function StepperModel({ part, selected, runtime }: VisualProps) {
  const angle = runtime?.type === 'stepper' ? runtime.angle : Number(0);
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <mesh position={[0, 9.5, 0]} castShadow>
        <cylinderGeometry args={[14, 14, 19, 30]} />
        <meshStandardMaterial color="#b8b8b8" metalness={0.65} roughness={0.35} />
      </mesh>
      <mesh position={[0, 19.3, 0]} castShadow>
        <cylinderGeometry args={[12.6, 12.6, 1.4, 30]} />
        <meshStandardMaterial color="#8f959c" metalness={0.7} roughness={0.3} />
      </mesh>
      <group position={[0, 20, 0]} rotation={[0, THREE.MathUtils.degToRad(angle), 0]}>
        <mesh position={[0, 2.4, 0]} castShadow>
          <cylinderGeometry args={[2.6, 2.6, 4.8, 14]} />
          <meshStandardMaterial color="#d7dbe0" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0, 4.9, 0]}>
          <boxGeometry args={[5.6, 1.2, 1.8]} />
          <meshStandardMaterial color="#c4c9cf" metalness={0.75} roughness={0.3} />
        </mesh>
      </group>
      <mesh position={[0, 6, 14.2]} castShadow>
        <boxGeometry args={[12, 5, 3]} />
        <meshStandardMaterial color="#1a1f27" roughness={0.7} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[-4.5 + i * 3, 6, 16.2]}>
          <boxGeometry args={[0.8, 2, 0.8]} />
          <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

export function BuzzerModel({ part, selected, runtime }: VisualProps) {
  const on = runtime?.type === 'buzzer' ? runtime.on : false;
  const pulseRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!pulseRef.current) return;
    const pulse = on ? 1 + Math.sin(clock.elapsedTime * 42) * 0.018 : 1;
    pulseRef.current.scale.setScalar(pulse);
  });
  return (
    <group>
      {selectedEdges(part.dimensions, selected, 0)}
      <group ref={pulseRef}>
        <mesh position={[0, 5, 0]} castShadow>
          <cylinderGeometry args={[6, 6.2, 10, 26]} />
          <meshStandardMaterial color="#1a1d22" roughness={0.55} />
        </mesh>
        <mesh position={[0, 10.15, 0]}>
          <cylinderGeometry args={[6.2, 6.2, 0.3, 26]} />
          <meshStandardMaterial color="#101215" roughness={0.6} />
        </mesh>
        <mesh position={[0, 10.35, 0]}>
          <cylinderGeometry args={[2.4, 2.4, 0.2, 18]} />
          <meshStandardMaterial color="#05070a" roughness={0.9} />
        </mesh>
      </group>
      {on ? <pointLight position={[0, 13, 0]} color="#ffd166" intensity={0.45} distance={16} decay={1.8} /> : null}
    </group>
  );
}

export function PartVisual(props: VisualProps) {
  switch (props.part.simulationModel) {
    case 'led':
      return <LedModel {...props} />;
    case 'rgb-led':
      return <RgbLedModel {...props} />;
    case 'seven-segment':
      return <SevenSegmentModel {...props} />;
    case 'traffic-light':
      return <TrafficLightModel {...props} />;
    case 'relay':
      return <RelayModel {...props} />;
    case 'pir':
      return <PirModel {...props} />;
    case 'flame':
    case 'soil':
      return <AnalogSensorModel {...props} />;
    case 'joystick':
      return <JoystickModel {...props} />;
    case 'keypad':
      return <KeypadModel {...props} />;
    case 'rotary-encoder':
      return <RotaryEncoderModel {...props} />;
    case 'stepper':
      return <StepperModel {...props} />;
    case 'buzzer':
      return <BuzzerModel {...props} />;
    case 'resistor':
      return <ResistorModel {...props} />;
    case 'pushbutton':
      return <ButtonModel {...props} />;
    default:
      return <ModuleModel {...props} />;
  }
}
