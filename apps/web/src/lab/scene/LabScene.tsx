import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Grid, Html, Line, OrbitControls, PerspectiveCamera, RoundedBox } from '@react-three/drei';
import { Crosshair, HelpCircle, Magnet, Maximize2, Move, RotateCw, View, X } from 'lucide-react';
import type { BoardDef, ComponentDef, ComponentInstance, PinDef, PinRef, Project, Vec3 } from '@voltix/core';
import { getPart, worldPinPosition } from '@voltix/core';
import type { ComponentRuntimeState } from '../../lib/types';
import { BreadboardModel, PartVisual, UnoModel } from './Models';
import { BREADBOARD_830 } from '@voltix/core';

interface SceneProps {
  project: Project;
  selectedId: string | null;
  selectedKind: 'instance' | 'wire' | null;
  pendingPin: PinRef | null;
  tool: 'select' | 'wire' | 'move';
  readOnly: boolean;
  dark: boolean;
  runtime: Map<string, ComponentRuntimeState>;
  simActive: boolean;
  serialActive: boolean;
  running: boolean;
  onSelectInstance: (id: string) => void;
  onSelectWire: (id: string) => void;
  onPinClick: (ref: PinRef, world: Vec3) => void;
  onButton: (instanceId: string, pressed: boolean) => void;
  onInput: (instanceId: string, key: string, value: unknown) => void;
  onMoveInstance: (id: string, position: Vec3) => void;
  onRotateInstance?: (id: string) => void;
  onBackground: () => void;
  command: SceneCommand | null;
  snap: number;
}

export type SceneCommandKind = 'fit' | 'top' | 'focus';
export interface SceneCommand {
  kind: SceneCommandKind;
  nonce: number;
}

const GOLD = '#d6b25e';
const DEFAULT_TARGET = new THREE.Vector3(0, 6, 38);

/** Enquadramento da bancada inteira, em coordenadas do mundo. */
function sceneBounds(project: Project): { center: THREE.Vector3; size: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = 0;
  for (const instance of project.circuit.instances) {
    const part = getPart(instance.componentId);
    if (!part) continue;
    const halfW = part.dimensions.width / 2;
    const halfD = part.dimensions.depth / 2;
    minX = Math.min(minX, instance.position.x - halfW);
    maxX = Math.max(maxX, instance.position.x + halfW);
    minZ = Math.min(minZ, instance.position.z - halfD);
    maxZ = Math.max(maxZ, instance.position.z + halfD);
    maxY = Math.max(maxY, instance.position.y + part.dimensions.height);
  }
  if (!Number.isFinite(minX)) return { center: new THREE.Vector3(0, 0, 0), size: 160 };
  return {
    center: new THREE.Vector3((minX + maxX) / 2, maxY * 0.35, (minZ + maxZ) / 2),
    size: Math.max(80, maxX - minX, maxZ - minZ),
  };
}

function snapValue(value: number, step: number): number {
  if (!step) return Math.round(value * 100) / 100;
  return Math.round(value / step) * step;
}


/** R3F dispara handlers de todos os objetos atingidos; só o mais próximo deve agir. */
function ownsFirstHit(event: ThreeEvent<PointerEvent>): boolean {
  const first = event.intersections[0]?.object;
  if (!first) return false;
  let node: THREE.Object3D | null = first;
  while (node) {
    if (node === event.object) return true;
    node = node.parent;
  }
  return false;
}

function worldPin(instance: ComponentInstance, pin: PinDef): Vec3 {
  return worldPinPosition(instance, pin);
}

function pinColor(role: string): string {
  if (role === 'power') return '#e8b34a';
  if (role === 'ground') return '#2b3038';
  if (role === 'analog') return '#4f7cff';
  if (role === 'pwm') return '#8b5cf6';
  return '#bfc6cf';
}

function BoardPinTargets({
  instance,
  board,
  onPinClick,
  active,
  onHover,
  pending,
}: {
  instance: ComponentInstance;
  board: BoardDef;
  onPinClick: (ref: PinRef, world: Vec3) => void;
  active: boolean;
  onHover: (pin: { label: string; world: Vec3 } | null) => void;
  pending: PinRef | null;
}) {
  return (
    <group>
      {board.pins.map((pin) => {
        const isPending = pending?.instanceId === instance.id && pending.pinId === pin.id;
        return (
          <group key={pin.id} position={[pin.anchor.x, pin.anchor.y, pin.anchor.z]}>
            <mesh
              visible={active || isPending}
              onPointerOver={(event) => {
                event.stopPropagation();
                onHover({ label: `${pin.label}${pin.functions?.[0] ? ` · ${pin.functions[0]}` : ''}`, world: pin.anchor });
              }}
              onPointerOut={() => onHover(null)}
              onPointerDown={(event) => {
                event.stopPropagation();
                onPinClick({ instanceId: instance.id, pinId: pin.id }, pin.anchor);
              }}
            >
              <sphereGeometry args={[1.25, 14, 10]} />
              <meshStandardMaterial color={isPending ? '#4f7cff' : pinColor(pin.role)} emissive={isPending ? '#4f7cff' : pinColor(pin.role)} emissiveIntensity={isPending ? 1.4 : 0.25} roughness={0.35} metalness={0.3} />
            </mesh>
            {active || isPending ? (
              <mesh position={[0, -0.55, 0]}>
                <cylinderGeometry args={[0.16, 0.16, 1.4, 8]} />
                <meshBasicMaterial color={isPending ? '#4f7cff' : '#e5e9f0'} transparent opacity={0.5} />
              </mesh>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

function ComponentPinTargets({
  instance,
  part,
  onPinClick,
  active,
  pending,
}: {
  instance: ComponentInstance;
  part: ComponentDef;
  onPinClick: (ref: PinRef, world: Vec3) => void;
  active: boolean;
  pending: PinRef | null;
}) {
  return (
    <group>
      {part.pins.map((pin) => {
        const isPending = pending?.instanceId === instance.id && pending.pinId === pin.id;
        const world = worldPin(instance, pin);
        return (
          <group key={pin.id} position={[pin.anchor.x, pin.anchor.y, pin.anchor.z]}>
            <mesh
              visible={active || isPending}
              onPointerDown={(event) => {
                event.stopPropagation();
                onPinClick({ instanceId: instance.id, pinId: pin.id }, world);
              }}
            >
              <sphereGeometry args={[1.15, 12, 10]} />
              <meshStandardMaterial color={isPending ? '#4f7cff' : GOLD} emissive={isPending ? '#4f7cff' : '#000000'} emissiveIntensity={isPending ? 1.6 : 0} metalness={0.6} roughness={0.3} />
            </mesh>
            {active ? (
              <mesh>
                <sphereGeometry args={[0.38, 8, 6]} />
                <meshBasicMaterial color={isPending ? '#4f7cff' : GOLD} />
              </mesh>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

function GenericBoardModel({ board, running }: { board: BoardDef; running: boolean }) {
  const w = board.dimensions.width;
  const d = board.dimensions.depth;
  return (
    <group>
      <RoundedBox args={[w, 1.6, d]} radius={0.8} smoothness={2} position={[0, -0.8, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#20303f" roughness={0.6} metalness={0.1} />
      </RoundedBox>
      {board.pins.map((pin, index) => (
        <group key={pin.id} position={[pin.anchor.x, 0, pin.anchor.z]}>
          <mesh position={[0, 1.2, 0]}>
            <boxGeometry args={[2.4, 2.2, 2.4]} />
            <meshStandardMaterial color="#15181c" roughness={0.7} />
          </mesh>
          <mesh position={[0, 4.8, 0]}>
            <boxGeometry args={[0.6, 7, 0.6]} />
            <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.3} />
          </mesh>
          {index === 0 ? null : null}
        </group>
      ))}
      <mesh position={[0, 2.2, 0]}>
        <boxGeometry args={[w * 0.4, 3, d * 0.4]} />
        <meshStandardMaterial color="#1b2330" roughness={0.8} />
      </mesh>
      <pointLight visible={running} position={[w / 2 - 3, 1.6, d / 2 - 3]} color="#3bff88" intensity={0.8} distance={10} />
      <mesh position={[w / 2 - 3, 0.4, d / 2 - 3]}>
        <sphereGeometry args={[0.5, 10, 8]} />
        <meshStandardMaterial color={running ? '#3bff88' : '#3b4a44'} emissive={running ? '#3bff88' : '#000'} emissiveIntensity={running ? 2 : 0} />
      </mesh>
    </group>
  );
}

function WireCable({
  points,
  color,
  selected,
  onSelect,
}: {
  points: Vec3[];
  color: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const geometry = useMemo(() => {
    const start = new THREE.Vector3(points[0]!.x, points[0]!.y, points[0]!.z);
    const end = new THREE.Vector3(points[1]!.x, points[1]!.y, points[1]!.z);
    const distance = start.distanceTo(end);
    const lift = Math.min(26, 4 + distance * 0.18);
    const curve = new THREE.CatmullRomCurve3([
      start,
      start.clone().add(new THREE.Vector3(0, 3.2, 0)),
      start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, lift, 0)),
      end.clone().add(new THREE.Vector3(0, 3.2, 0)),
      end,
    ]);
    return new THREE.TubeGeometry(curve, Math.max(24, Math.min(80, Math.round(distance * 0.9))), selected ? 0.78 : 0.54, 7, false);
  }, [points, selected]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh geometry={geometry} castShadow onPointerDown={(event) => { event.stopPropagation(); onSelect(); }}>
        <meshStandardMaterial color={selected ? '#4f7cff' : color} roughness={0.45} metalness={0.05} emissive={selected ? '#4f7cff' : '#000000'} emissiveIntensity={selected ? 0.5 : 0} />
      </mesh>
      {points.map((point, index) => (
        <mesh key={index} position={[point.x, point.y, point.z]}>
          <sphereGeometry args={[selected ? 1.1 : 0.8, 10, 8]} />
          <meshStandardMaterial color={selected ? '#4f7cff' : '#30343a'} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function LabContent(props: SceneProps) {
  const { project, selectedId, selectedKind, pendingPin, tool, readOnly, runtime, simActive, serialActive, running, dark, snap, command } = props;
  const { camera, gl, raycaster } = useThree();
  const controls = useRef<any>(null);
  const [hoverPin, setHoverPin] = useState<{ label: string; world: Vec3 } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ id: string; position: Vec3 } | null>(null);
  const [dragOrigin, setDragOrigin] = useState<Vec3 | null>(null);
  const [hoverPoint, setHoverPoint] = useState<Vec3 | null>(null);
  const dragPreviewRef = useRef<{ id: string; position: Vec3 } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const flight = useRef<{
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPos: THREE.Vector3;
    toTarget: THREE.Vector3;
    t: number;
  } | null>(null);
  const dragRef = useRef<{
    id: string;
    startPoint: THREE.Vector3;
    startPos: Vec3;
    plane: THREE.Plane;
    moved: boolean;
  } | null>(null);

  const moveCamera = useCallback(
    (position: THREE.Vector3, target: THREE.Vector3) => {
      const currentTarget = controls.current?.target as THREE.Vector3 | undefined;
      flight.current = {
        fromPos: camera.position.clone(),
        fromTarget: currentTarget ? currentTarget.clone() : DEFAULT_TARGET.clone(),
        toPos: position.clone(),
        toTarget: target.clone(),
        t: 0,
      };
    },
    [camera],
  );

  const fitAll = useCallback(() => {
    const { center, size } = sceneBounds(propsRef.current.project);
    const direction = new THREE.Vector3(0.44, 0.58, 0.69).normalize();
    const distance = size * 1.35 + 48;
    moveCamera(center.clone().addScaledVector(direction, distance), center);
  }, [moveCamera]);

  const topView = useCallback(() => {
    const { center, size } = sceneBounds(propsRef.current.project);
    const target = center.clone().setY(2);
    moveCamera(target.clone().add(new THREE.Vector3(0, size * 1.55 + 70, size * 0.12 + 6)), target);
  }, [moveCamera]);

  const focusInstance = useCallback(
    (id?: string | null) => {
      const instance = id ? propsRef.current.project.circuit.instances.find((item) => item.id === id) : undefined;
      const part = instance ? getPart(instance.componentId) : undefined;
      if (!instance || !part) {
        fitAll();
        return;
      }
      const radius = Math.max(part.dimensions.width, part.dimensions.depth, part.dimensions.height, 18);
      const center = new THREE.Vector3(instance.position.x, instance.position.y + part.dimensions.height * 0.45, instance.position.z);
      const direction = new THREE.Vector3(0.45, 0.62, 0.75).normalize();
      moveCamera(center.clone().addScaledVector(direction, radius * 1.75 + 38), center);
      gl.domElement.focus();
    },
    [fitAll, gl, moveCamera],
  );

  useFrame((_, delta) => {
    const active = flight.current;
    if (!active) return;
    active.t = Math.min(1, active.t + delta * 3.4);
    const eased = 1 - Math.pow(1 - active.t, 3);
    camera.position.lerpVectors(active.fromPos, active.toPos, eased);
    const orbit = controls.current;
    if (orbit?.target) {
      orbit.target.lerpVectors(active.fromTarget, active.toTarget, eased);
      orbit.update();
    }
    if (active.t >= 1) flight.current = null;
  });

  useEffect(() => {
    if (!command) return;
    if (command.kind === 'fit') fitAll();
    else if (command.kind === 'top') topView();
    else if (command.kind === 'focus') focusInstance(propsRef.current.selectedId);
    // A nonce dispara o comando mesmo quando o tipo se repete.
  }, [command?.nonce]);

  const boardInstance = project.circuit.instances.find((i) => i.id === project.circuit.boardInstanceId);
  const boardPart = boardInstance ? (getPart(boardInstance.componentId) as BoardDef | undefined) : undefined;

  const beginDrag = useCallback(
    (event: ThreeEvent<PointerEvent>, instance: ComponentInstance) => {
      if (readOnly || tool !== 'select') return;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -instance.position.y);
      const point = new THREE.Vector3();
      if (!event.ray.intersectPlane(plane, point)) return;
      dragRef.current = {
        id: instance.id,
        startPoint: point.clone(),
        startPos: { ...instance.position },
        plane,
        moved: false,
      };
      setDragOrigin({ ...instance.position });
      props.onSelectInstance(instance.id);
      gl.domElement.style.cursor = 'grabbing';
      if (controls.current) controls.current.enabled = false;
    },
    [gl, props, readOnly, tool],
  );

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const rect = gl.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const point = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(drag.plane, point)) return;
      const dx = point.x - drag.startPoint.x;
      const dz = point.z - drag.startPoint.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.2) drag.moved = true;
      const step = propsRef.current.snap;
      const preview = {
        id: drag.id,
        position: {
          x: Math.round(snapValue(drag.startPos.x + dx, step) * 100) / 100,
          y: drag.startPos.y,
          z: Math.round(snapValue(drag.startPos.z + dz, step) * 100) / 100,
        },
      };
      dragPreviewRef.current = preview;
      setDragPreview(preview);
    };
    const onUp = () => {
      const drag = dragRef.current;
      if (drag) {
        const preview = dragPreviewRef.current;
        if (drag.moved && preview && preview.id === drag.id) propsRef.current.onMoveInstance(drag.id, preview.position);
      }
      dragRef.current = null;
      dragPreviewRef.current = null;
      setDragPreview(null);
      setDragOrigin(null);
      gl.domElement.style.cursor = '';
      if (controls.current) controls.current.enabled = true;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [camera, gl, raycaster]);

  useEffect(() => {
    if (controls.current) controls.current.enabled = !dragRef.current;
  }, [dragPreview]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        setHoverPin(null);
        setHoverPoint(null);
        return;
      }
      if (key === 'f') {
        event.preventDefault();
        focusInstance(propsRef.current.selectedId);
        return;
      }
      if (key === 't') {
        event.preventDefault();
        topView();
        return;
      }
      if (key === '0' || key === 'home') {
        event.preventDefault();
        fitAll();
        return;
      }
      if (key === 'r' && propsRef.current.selectedId) {
        event.preventDefault();
        propsRef.current.onRotateInstance?.(propsRef.current.selectedId);
        return;
      }
      if (event.key.startsWith('Arrow')) {
        const current = propsRef.current;
        if (current.readOnly || !current.selectedId) return;
        const instance = current.project.circuit.instances.find((item) => item.id === current.selectedId);
        if (!instance) return;
        const step = current.snap || 2.54;
        const amount = event.shiftKey ? step * 5 : step;
        let dx = 0;
        let dz = 0;
        if (event.key === 'ArrowLeft') dx = -amount;
        else if (event.key === 'ArrowRight') dx = amount;
        else if (event.key === 'ArrowUp') dz = -amount;
        else if (event.key === 'ArrowDown') dz = amount;
        if (!dx && !dz) return;
        event.preventDefault();
        current.onMoveInstance(current.selectedId, {
          x: Math.round((instance.position.x + dx) * 100) / 100,
          y: instance.position.y,
          z: Math.round((instance.position.z + dz) * 100) / 100,
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fitAll, focusInstance, topView]);

  const breadboardPins = useMemo(() => {
    return BREADBOARD_830.pins
      .filter((pin) => pin.role === 'passive' || pin.group === 'rails')
      .map((pin) => ({ id: pin.id, x: pin.anchor.x, z: pin.anchor.z }));
  }, []);

  const handleBreadboardPoint = useCallback(
    (event: ThreeEvent<PointerEvent>, instance: ComponentInstance) => {
      if (tool !== 'wire') {
        props.onSelectInstance(instance.id);
        return false;
      }
      const local = new THREE.Vector3(event.point.x - instance.position.x, 0, event.point.z - instance.position.z);
      const angle = -THREE.MathUtils.degToRad(instance.rotation.y);
      const rotated = local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      let nearest: { id: string; distance: number } | null = null;
      for (const pin of breadboardPins) {
        const dx = pin.x - rotated.x;
        const dz = pin.z - rotated.z;
        const distance = Math.hypot(dx, dz);
        if (!nearest || distance < nearest.distance) nearest = { id: pin.id, distance };
      }
      if (nearest && nearest.distance < 1.65) {
        const pin = BREADBOARD_830.pins.find((p) => p.id === nearest!.id)!;
        const world = worldPin(instance, pin);
        props.onPinClick({ instanceId: instance.id, pinId: pin.id }, world);
        return true;
      }
      props.onBackground();
      return false;
    },
    [breadboardPins, props, tool],
  );

  const layoutInstances = useMemo(() => {
    if (!dragPreview) return project.circuit.instances;
    return project.circuit.instances.map((instance) =>
      instance.id === dragPreview.id ? { ...instance, position: dragPreview.position } : instance,
    );
  }, [project.circuit.instances, dragPreview]);

  const wireSegments = useMemo(() => {
    return project.circuit.wires
      .map((wire) => {
        const from = layoutInstances.find((i) => i.id === wire.from.instanceId);
        const to = layoutInstances.find((i) => i.id === wire.to.instanceId);
        if (!from || !to) return null;
        const fromPart = getPart(from.componentId);
        const toPart = getPart(to.componentId);
        const fromPin = fromPart?.pins.find((p) => p.id === wire.from.pinId);
        const toPin = toPart?.pins.find((p) => p.id === wire.to.pinId);
        if (!fromPin || !toPin) return null;
        return {
          wire,
          points: [worldPin(from, fromPin), worldPin(to, toPin)] as [Vec3, Vec3],
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [project.circuit.wires, layoutInstances]);

  const pendingWorld = useMemo(() => {
    if (!pendingPin) return null;
    const instance = layoutInstances.find((i) => i.id === pendingPin.instanceId);
    if (!instance) return null;
    const part = getPart(instance.componentId);
    const pin = part?.pins.find((p) => p.id === pendingPin.pinId);
    return pin ? worldPin(instance, pin) : null;
  }, [pendingPin, layoutInstances]);

  const previewTarget = hoverPin?.world ?? hoverPoint;

  return (
    <>
      <PerspectiveCamera makeDefault position={[92, 142, 178]} fov={34} near={1} far={2400} />
      <OrbitControls
        ref={controls}
        makeDefault
        target={[0, 6, 38]}
        enableDamping
        dampingFactor={0.08}
        minDistance={55}
        maxDistance={460}
        maxPolarAngle={Math.PI / 2.06}
        minPolarAngle={0.12}
      />

      <color attach="background" args={[dark ? '#0c1219' : '#e9eae3']} />
      <fog attach="fog" args={[dark ? '#0c1219' : '#e9eae3', 380, 900]} />

      <ambientLight intensity={dark ? 0.5 : 0.62} />
      <hemisphereLight args={[dark ? '#2a3b55' : '#ffffff', dark ? '#0a0f15' : '#b9b7a9', dark ? 0.5 : 0.7]} />
      <directionalLight
        position={[80, 170, 90]}
        intensity={dark ? 1.5 : 1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-180}
        shadow-camera-right={180}
        shadow-camera-top={180}
        shadow-camera-bottom={-180}
        shadow-bias={-0.0008}
      />
      <directionalLight position={[-100, 80, -60]} intensity={dark ? 0.55 : 0.65} color={dark ? '#6b86b8' : '#dfe8ff'} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.75, 30]} receiveShadow>
        <planeGeometry args={[900, 700]} />
        <meshStandardMaterial color={dark ? '#111a23' : '#e3e3da'} roughness={0.95} />
      </mesh>
      <Grid
        position={[0, -0.7, 30]}
        args={[800, 600]}
        cellSize={10}
        cellThickness={0.4}
        cellColor={dark ? '#1e2a36' : '#cfd2c6'}
        sectionSize={50}
        sectionThickness={0.9}
        sectionColor={dark ? '#2c3d4e' : '#b9bfae'}
        fadeDistance={600}
        fadeStrength={1.6}
        infiniteGrid
      />

      {project.circuit.instances.map((instance) => {
        const part = getPart(instance.componentId);
        if (!part) return null;
        if (part.id === 'breadboard-830') {
          const bbPosition = dragPreview?.id === instance.id ? dragPreview.position : instance.position;
          return (
            <group
              key={instance.id}
              position={[bbPosition.x, bbPosition.y + (dragPreview?.id === instance.id ? 0.7 : 0), bbPosition.z]}
              rotation={[0, THREE.MathUtils.degToRad(instance.rotation.y), 0]}
              onPointerOver={() => {
                if (!readOnly && tool === 'select') gl.domElement.style.cursor = 'grab';
              }}
              onPointerOut={() => {
                if (!dragRef.current) gl.domElement.style.cursor = '';
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                props.onSelectInstance(instance.id);
                focusInstance(instance.id);
              }}
            >
              <BreadboardModel instance={instance} selected={selectedKind === 'instance' && selectedId === instance.id} />
              <mesh
                position={[0, 8.36, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  if (!ownsFirstHit(event)) return;
                  const handled = handleBreadboardPoint(event, instance);
                  if (handled) return;
                  if (tool === 'wire') props.onBackground();
                  else beginDrag(event, instance);
                }}
                onPointerMove={(event) => {
                  if (tool !== 'wire') return;
                  const local = new THREE.Vector3(event.point.x - instance.position.x, 0, event.point.z - instance.position.z);
                  const rotated = local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(instance.rotation.y));
                  let nearest: { x: number; z: number; distance: number } | null = null;
                  for (const pin of breadboardPins) {
                    const distance = Math.hypot(pin.x - rotated.x, pin.z - rotated.z);
                    if (!nearest || distance < nearest.distance) nearest = { x: pin.x, z: pin.z, distance };
                  }
                  if (nearest && nearest.distance < 2) {
                    setHoverPoint({ x: instance.position.x + nearest.x, y: instance.position.y + 8.4, z: instance.position.z + nearest.z });
                  } else {
                    setHoverPoint({ x: event.point.x, y: instance.position.y + 8.4, z: event.point.z });
                  }
                }}
                onPointerOut={() => setHoverPoint(null)}
              >
                <planeGeometry args={[165, 55]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            </group>
          );
        }

        const isBoard = part.category === 'boards';
        if (isBoard) {
          const board = part as BoardDef;
          const isCore = board.id === 'arduino-uno-r3' || board.id === 'arduino-nano';
          const boardPosition = dragPreview?.id === instance.id ? dragPreview.position : instance.position;
          return (
            <group
              key={instance.id}
              position={[boardPosition.x, boardPosition.y + (dragPreview?.id === instance.id ? 0.7 : 0), boardPosition.z]}
              rotation={[0, THREE.MathUtils.degToRad(instance.rotation.y), 0]}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.stopPropagation();
                if (!ownsFirstHit(event)) return;
                props.onSelectInstance(instance.id);
                if (!readOnly && tool === 'select') beginDrag(event, instance);
              }}
              onPointerOver={() => {
                if (!readOnly && tool === 'select') gl.domElement.style.cursor = 'grab';
              }}
              onPointerOut={() => {
                if (!dragRef.current) gl.domElement.style.cursor = '';
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                props.onSelectInstance(instance.id);
                focusInstance(instance.id);
              }}
            >
              {isCore ? (
                <UnoModel board={board} running={running} serialActive={serialActive} />
              ) : (
                <GenericBoardModel board={board} running={running} />
              )}
              {isCore ? (
                <BoardPinTargets
                  instance={instance}
                  board={board}
                  onPinClick={props.onPinClick}
                  active={tool === 'wire' || (selectedKind === 'instance' && selectedId === instance.id)}
                  onHover={setHoverPin}
                  pending={pendingPin}
                />
              ) : null}
              {selectedKind === 'instance' && selectedId === instance.id ? (
                <lineSegments position={[0, 4, 0]}>
                  <edgesGeometry args={[new THREE.BoxGeometry(board.dimensions.width + 3, 10, board.dimensions.depth + 3)]} />
                  <lineBasicMaterial color="#4f7cff" />
                </lineSegments>
              ) : null}
            </group>
          );
        }

        const position = dragPreview?.id === instance.id ? dragPreview.position : instance.position;
        const selected = selectedKind === 'instance' && selectedId === instance.id;
        return (
          <group
            key={instance.id}
            position={[position.x, position.y + (dragPreview?.id === instance.id ? 0.7 : 0), position.z]}
            rotation={[0, THREE.MathUtils.degToRad(instance.rotation.y), 0]}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              if (!ownsFirstHit(event)) return;
              if (part.simulationModel === 'pushbutton' && simActive) return;
              props.onSelectInstance(instance.id);
              if (!readOnly && tool === 'select') beginDrag(event, instance);
            }}
            onPointerOver={() => {
              if (!readOnly && tool === 'select' && part.simulationModel !== 'pushbutton') gl.domElement.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              if (!dragRef.current) gl.domElement.style.cursor = '';
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              props.onSelectInstance(instance.id);
              focusInstance(instance.id);
            }}
          >
            <PartVisual
              instance={instance}
              part={part}
              runtime={runtime.get(instance.id)}
              selected={selected}
              simActive={simActive}
              onSelect={() => props.onSelectInstance(instance.id)}
              onButton={(pressed) => props.onButton(instance.id, pressed)}
              onInput={(key, value) => props.onInput(instance.id, key, value)}
            />
            <ComponentPinTargets
              instance={instance}
              part={part}
              onPinClick={props.onPinClick}
              active={tool === 'wire' || selected}
              pending={pendingPin}
            />
            {simActive && part.simulationModel === 'pushbutton' ? (
              <mesh position={[0, 7.4, 0]} onPointerDown={(event) => { event.stopPropagation(); props.onButton(instance.id, true); }} onPointerUp={() => props.onButton(instance.id, false)} onPointerOut={() => props.onButton(instance.id, false)}>
                <sphereGeometry args={[4.8, 12, 10]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            ) : null}
          </group>
        );
      })}

      {wireSegments.map(({ wire, points }) => (
        <WireCable
          key={wire.id}
          points={points as unknown as Vec3[]}
          color={wire.color}
          selected={selectedKind === 'wire' && selectedId === wire.id}
          onSelect={() => props.onSelectWire(wire.id)}
        />
      ))}

      {dragOrigin && dragPreview ? (
        <group>
          <mesh position={[dragOrigin.x, dragOrigin.y + 0.25, dragOrigin.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[5.6, 6.3, 40]} />
            <meshBasicMaterial color="#4f7cff" transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <Line
            points={[
              [dragOrigin.x, dragOrigin.y + 0.4, dragOrigin.z],
              [dragPreview.position.x, dragPreview.position.y + 0.4, dragPreview.position.z],
            ]}
            color="#4f7cff"
            dashed
            dashSize={2.2}
            gapSize={1.4}
            lineWidth={1.4}
          />
          <Html
            position={[dragPreview.position.x, dragPreview.position.y + 13, dragPreview.position.z]}
            center
            distanceFactor={260}
            style={{ pointerEvents: 'none' }}
            zIndexRange={[20, 0]}
          >
            <div className="scene-drag-chip mono">
              X {dragPreview.position.x.toFixed(2)} · Z {dragPreview.position.z.toFixed(2)} mm
            </div>
          </Html>
        </group>
      ) : null}

      {pendingWorld && previewTarget ? (
        <Line
          points={[
            [pendingWorld.x, pendingWorld.y + 1.6, pendingWorld.z],
            [(pendingWorld.x + previewTarget.x) / 2, Math.max(pendingWorld.y, previewTarget.y) + 12, (pendingWorld.z + previewTarget.z) / 2],
            [previewTarget.x, previewTarget.y + 1.6, previewTarget.z],
          ]}
          color="#4f7cff"
          lineWidth={2}
          dashed
          dashSize={2.2}
          gapSize={1.4}
        />
      ) : null}

      {hoverPin ? (
        <Html position={[hoverPin.world.x, hoverPin.world.y + 9, hoverPin.world.z]} center distanceFactor={210} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div
            style={{
              background: dark ? 'rgba(16,23,31,0.92)' : 'rgba(255,255,255,0.95)',
              border: '1px solid var(--line-strong)',
              color: dark ? '#e8eef7' : '#101821',
              padding: '3px 7px',
              borderRadius: 5,
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 10,
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 12px rgba(0,0,0,0.16)',
            }}
          >
            {hoverPin.label}
          </div>
        </Html>
      ) : null}

      <mesh position={[0, -0.6, 30]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={() => props.onBackground()} visible={false}>
        <planeGeometry args={[800, 600]} />
      </mesh>
    </>
  );
}

export type LabSceneProps = Omit<SceneProps, 'command' | 'snap'>;

export function LabScene(props: LabSceneProps) {
  const [command, setCommand] = useState<SceneCommand | null>(null);
  const [snap, setSnap] = useState<number>(() => {
    if (typeof window === 'undefined') return 1.27;
    const raw = window.localStorage.getItem('voltix.scene.snap');
    if (raw === null) return 1.27;
    const stored = Number(raw);
    return [0, 1.27, 2.54, 5.08].includes(stored) ? stored : 1.27;
  });
  const [help, setHelp] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('voltix.scene.help') !== '0';
  });

  useEffect(() => {
    window.localStorage.setItem('voltix.scene.snap', String(snap));
  }, [snap]);

  useEffect(() => {
    window.localStorage.setItem('voltix.scene.help', help ? '1' : '0');
  }, [help]);

  const issue = (kind: SceneCommandKind) => setCommand({ kind, nonce: Date.now() });

  return (
    <div className="scene-shell">
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ position: [92, 142, 178], fov: 34, near: 1, far: 2400 }}
        onPointerMissed={() => props.onBackground()}
        style={{ width: '100%', height: '100%', touchAction: 'none' }}
      >
        <LabContent {...props} command={command} snap={snap} />
      </Canvas>

      <div className="scene-toolbar" role="toolbar" aria-label="Controles da bancada 3D">
        <div className="scene-tool-group">
          <button className="scene-tool" onClick={() => issue('fit')} title="Enquadrar a bancada inteira (0)" aria-label="Enquadrar a bancada">
            <Maximize2 size={13} />
            <span>Enquadrar</span>
          </button>
          <button className="scene-tool" onClick={() => issue('top')} title="Vista superior (T)" aria-label="Vista superior">
            <View size={13} />
          </button>
          <button
            className="scene-tool"
            onClick={() => issue('focus')}
            disabled={!props.selectedId}
            title={props.selectedId ? 'Focar a peça selecionada (F)' : 'Selecione uma peça para focar (F)'}
            aria-label="Focar peça selecionada"
          >
            <Crosshair size={13} />
          </button>
        </div>
        <label className="scene-snap" title="Passo do snap ao arrastar e com as setas">
          <Magnet size={13} />
          <span>Snap</span>
          <select
            className="select input-sm"
            value={snap}
            onChange={(event) => setSnap(Number(event.target.value))}
            aria-label="Passo do snap em milímetros"
          >
            <option value={1.27}>1,27 mm</option>
            <option value={2.54}>2,54 mm</option>
            <option value={5.08}>5,08 mm</option>
            <option value={0}>livre</option>
          </select>
        </label>
        <button
          className={`scene-tool ${help ? 'active' : ''}`}
          onClick={() => setHelp((value) => !value)}
          title="Dicas de manipulação"
          aria-label="Alternar dicas de manipulação"
          aria-pressed={help}
        >
          <HelpCircle size={13} />
        </button>
      </div>

      {help ? (
        <section className="scene-help" aria-label="Dicas de manipulação da bancada">
          <header>
            <strong>Bancada 3D</strong>
            <button className="icon-btn" onClick={() => setHelp(false)} aria-label="Fechar dicas">
              <X size={12} />
            </button>
          </header>
          <ul>
            <li>
              <Move size={11} /> Arraste peças com o botão esquerdo. O snap atual é <strong>{snap ? `${snap.toLocaleString('pt-BR')} mm` : 'livre'}</strong>.
            </li>
            <li>
              <RotateCw size={11} /> <kbd>R</kbd> gira 90°. <kbd>F</kbd> foca a seleção, <kbd>T</kbd> vista superior, <kbd>0</kbd> enquadra tudo.
            </li>
            <li>
              <Move size={11} /> Setas movem a peça selecionada; <kbd>Shift</kbd> + setas move 5× o snap.
            </li>
            <li>Role para zoom, botão direito orbita e botão do meio dá pan. Duplo clique foca a peça.</li>
            <li>No modo Fio, clique na origem e depois no destino. <kbd>Esc</kbd> cancela.</li>
          </ul>
        </section>
      ) : null}
    </div>
  );
}

