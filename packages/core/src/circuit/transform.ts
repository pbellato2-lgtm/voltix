import type { Circuit, ComponentInstance, PinDef, Rotation3, Vec3 } from '../types.js';

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

const DEG = Math.PI / 180;

/** Rotação Euler ordem YXZ (yaw, pitch, roll), compatível com a cena Three.js. */
export function rotatePoint(p: Vec3, rotation: Rotation3): Vec3 {
  const rx = rotation.x * DEG;
  const ry = rotation.y * DEG;
  const rz = rotation.z * DEG;

  // Rz
  let x = p.x * Math.cos(rz) - p.y * Math.sin(rz);
  let y = p.x * Math.sin(rz) + p.y * Math.cos(rz);
  let z = p.z;
  // Rx
  let y2 = y * Math.cos(rx) - z * Math.sin(rx);
  let z2 = y * Math.sin(rx) + z * Math.cos(rx);
  y = y2;
  z = z2;
  // Ry
  const x2 = x * Math.cos(ry) + z * Math.sin(ry);
  const z3 = -x * Math.sin(ry) + z * Math.cos(ry);

  return { x: x2 + 0, y: y + 0, z: z3 + 0 };
}

export function worldPosition(instance: ComponentInstance, local: Vec3): Vec3 {
  const r = rotatePoint(local, instance.rotation);
  return {
    x: instance.position.x + r.x,
    y: instance.position.y + r.y,
    z: instance.position.z + r.z,
  };
}

export function worldPinPosition(instance: ComponentInstance, pin: PinDef): Vec3 {
  return worldPosition(instance, pin.anchor);
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
