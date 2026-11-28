import type { CameraFeedId, RoomId, RoomNodeConfig } from './types';

/**
 * Configuracion central del mapa 3D:
 * Define las 8 habitaciones vigiladas + la Oficina, sus limites fisicos,
 * camaras fijas, coordenadas en el minimapa tactil y el grafo de conexiones.
 */
export const BUILDING_MAP_CONFIG: Record<RoomId, RoomNodeConfig> = {
  CAM_1A: {
    id: 'CAM_1A',
    cameraId: 'CAM_1A',
    code: 'CAM 1A',
    name: 'Escenario',
    zone: 'TARIMA PRINCIPAL · TELÓN',
    connections: ['CAM_1B'],
    bounds: { minX: -2.6, maxX: 2.6, minZ: -11.8, maxZ: -8.2 },
    waypoint: [0.0, 0.42, -10.55],
    camera: {
      position: [-1.35, 2.55, -8.35],
      lookAt: [0.15, 1.35, -10.8],
      fov: 62,
    },
    minimap: { x: 38, y: 4, w: 24, h: 14 },
  },
  CAM_1B: {
    id: 'CAM_1B',
    cameraId: 'CAM_1B',
    code: 'CAM 1B',
    name: 'Comedor',
    zone: 'SALÓN CENTRAL · MESAS',
    connections: ['CAM_1A', 'CAM_2A', 'CAM_2B', 'CAM_3A', 'CAM_3B', 'CAM_4B'],
    bounds: { minX: -2.6, maxX: 2.6, minZ: -8.2, maxZ: -2.2 },
    waypoint: [-1.75, 0.0, -4.4],
    camera: {
      position: [2.25, 2.78, -7.85],
      lookAt: [-0.35, 0.95, -4.4],
      fov: 62,
    },
    minimap: { x: 35, y: 23, w: 30, h: 24 },
  },
  CAM_2A: {
    id: 'CAM_2A',
    cameraId: 'CAM_2A',
    code: 'CAM 2A',
    name: 'Cocina',
    zone: 'ÁREA DE SERVICIO · FOGONES',
    connections: ['CAM_1B', 'CAM_3A'],
    bounds: { minX: 4.8, maxX: 8.6, minZ: -7.8, maxZ: -3.6 },
    waypoint: [7.65, 0.0, -5.25],
    camera: {
      position: [5.1, 2.72, -3.95],
      lookAt: [7.1, 1.05, -6.2],
      fov: 60,
    },
    minimap: { x: 74, y: 21, w: 22, h: 18 },
  },
  CAM_2B: {
    id: 'CAM_2B',
    cameraId: 'CAM_2B',
    code: 'CAM 2B',
    name: 'Pasillo Izquierdo',
    zone: 'ALA OESTE · ACCESO OFICINA',
    connections: ['OFFICE', 'CAM_1B', 'CAM_3B', 'CAM_4A'],
    bounds: { minX: -4.8, maxX: -2.6, minZ: -5.4, maxZ: 2.4 },
    waypoint: [-3.4, 0.0, -2.0],
    camera: {
      position: [-3.7, 2.65, -4.9],
      lookAt: [-3.3, 1.1, 0.1],
      fov: 58,
    },
    minimap: { x: 24, y: 52, w: 15, h: 28 },
  },
  CAM_3A: {
    id: 'CAM_3A',
    cameraId: 'CAM_3A',
    code: 'CAM 3A',
    name: 'Pasillo Derecho',
    zone: 'ALA ESTE · ACCESO OFICINA',
    connections: ['OFFICE', 'CAM_1B', 'CAM_2A', 'CAM_4B'],
    bounds: { minX: 2.6, maxX: 4.8, minZ: -5.4, maxZ: 2.4 },
    waypoint: [3.4, 0.0, -2.0],
    camera: {
      position: [3.7, 2.65, -4.9],
      lookAt: [3.3, 1.1, 0.1],
      fov: 58,
    },
    minimap: { x: 61, y: 52, w: 15, h: 28 },
  },
  CAM_3B: {
    id: 'CAM_3B',
    cameraId: 'CAM_3B',
    code: 'CAM 3B',
    name: 'Almacén',
    zone: 'DEPÓSITO · REPUESTOS',
    connections: ['CAM_1B', 'CAM_2B', 'CAM_4A'],
    bounds: { minX: -8.4, maxX: -4.8, minZ: -7.6, maxZ: -3.2 },
    waypoint: [-6.35, 0.0, -5.65],
    camera: {
      position: [-5.35, 2.45, -4.05],
      lookAt: [-7.3, 1.05, -6.1],
      fov: 62,
    },
    minimap: { x: 4, y: 21, w: 22, h: 18 },
  },
  CAM_4A: {
    id: 'CAM_4A',
    cameraId: 'CAM_4A',
    code: 'CAM 4A',
    name: 'Ventilación',
    zone: 'CONDUCTOS · SECTOR OESTE',
    connections: ['CAM_3B', 'CAM_2B', 'OFFICE'],
    bounds: { minX: -8.4, maxX: -4.8, minZ: -3.2, maxZ: 1.4 },
    waypoint: [-6.6, 0.0, -0.35],
    camera: {
      position: [-6.6, 1.78, -2.85],
      lookAt: [-6.6, 1.05, 0.7],
      fov: 66,
    },
    minimap: { x: 4, y: 54, w: 16, h: 22 },
  },
  CAM_4B: {
    id: 'CAM_4B',
    cameraId: 'CAM_4B',
    code: 'CAM 4B',
    name: 'Baño',
    zone: 'ASEOS · SECTOR ESTE',
    connections: ['CAM_3A', 'CAM_1B'],
    bounds: { minX: 4.8, maxX: 8.6, minZ: -3.6, maxZ: 1.4 },
    waypoint: [6.75, 0.0, -2.15],
    camera: {
      position: [5.15, 2.72, 1.05],
      lookAt: [7.15, 1.1, -1.6],
      fov: 60,
    },
    minimap: { x: 80, y: 54, w: 16, h: 22 },
  },
  OFFICE: {
    id: 'OFFICE',
    cameraId: null,
    code: 'OFICINA',
    name: 'Oficina de Guardia',
    zone: 'PUESTO CENTRAL',
    connections: ['CAM_2B', 'CAM_3A', 'CAM_4A'],
    bounds: { minX: -2.6, maxX: 2.6, minZ: -2.2, maxZ: 2.4 },
    waypoint: [0, 0, -0.15],
    minimap: { x: 42, y: 66, w: 16, h: 16 },
  },
};

export const CAMERA_ROOM_IDS: CameraFeedId[] = [
  'CAM_1A',
  'CAM_1B',
  'CAM_2A',
  'CAM_2B',
  'CAM_3A',
  'CAM_3B',
  'CAM_4A',
  'CAM_4B',
];

export const CAMERA_ROOM_LIST: RoomNodeConfig[] = CAMERA_ROOM_IDS.map(
  (id) => BUILDING_MAP_CONFIG[id],
);

export const ALL_MAP_NODES: RoomNodeConfig[] = [
  ...CAMERA_ROOM_LIST,
  BUILDING_MAP_CONFIG.OFFICE,
];

export function getConnectedRooms(roomId: RoomId): RoomId[] {
  return [...BUILDING_MAP_CONFIG[roomId].connections];
}

export function areRoomsConnected(a: RoomId, b: RoomId): boolean {
  return BUILDING_MAP_CONFIG[a].connections.includes(b);
}

/**
 * Devuelve pares unicos de conexiones entre habitaciones para dibujar rutas
 * en el minimapa o validar navegacion de entidades.
 */
export function getUniqueMapEdges(): Array<[RoomId, RoomId]> {
  const seen = new Set<string>();
  const edges: Array<[RoomId, RoomId]> = [];
  for (const node of ALL_MAP_NODES) {
    for (const target of node.connections) {
      const key = node.id < target ? `${node.id}::${target}` : `${target}::${node.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([node.id, target]);
      }
    }
  }
  return edges;
}

const PORTAL_WAYPOINTS: Record<string, [number, number, number][]> = {
  'CAM_1A->CAM_1B': [[0.0, 0.42, -8.7], [0.0, 0.0, -8.1]],
  'CAM_1B->CAM_2B': [[-2.6, 0.0, -4.3]],
  'CAM_1B->CAM_3A': [[2.6, 0.0, -4.3]],
  'CAM_1B->CAM_2A': [[2.6, 0.0, -4.3], [3.7, 0.0, -5.0], [4.8, 0.0, -5.5]],
  'CAM_1B->CAM_3B': [[-2.6, 0.0, -4.3], [-3.7, 0.0, -5.0], [-4.8, 0.0, -5.4]],
  'CAM_1B->CAM_4B': [[2.6, 0.0, -4.3], [3.6, 0.0, -2.5], [4.8, 0.0, -1.0]],
  'CAM_2A->CAM_3A': [[4.8, 0.0, -5.5]],
  'CAM_2B->CAM_3B': [[-4.8, 0.0, -5.4]],
  'CAM_2B->CAM_4A': [[-4.8, 0.0, -0.85]],
  'CAM_3A->CAM_4B': [[4.8, 0.0, -1.0]],
  'CAM_3B->CAM_4A': [[-6.6, 0.0, -3.2]],
};

export function getRoomWaypoint(roomId: RoomId): [number, number, number] {
  return BUILDING_MAP_CONFIG[roomId].waypoint ?? [0, 0, 0];
}

/**
 * Construye la ruta fisica sin atravesar paredes entre dos habitaciones conectadas.
 */
export function getRoomWalkPath(
  from: RoomId,
  to: RoomId,
): [number, number, number][] {
  const start = getRoomWaypoint(from);
  const end = getRoomWaypoint(to);
  const forwardKey = `${from}->${to}`;
  const reverseKey = `${to}->${from}`;

  if (PORTAL_WAYPOINTS[forwardKey]) {
    return [start, ...PORTAL_WAYPOINTS[forwardKey], end];
  }
  if (PORTAL_WAYPOINTS[reverseKey]) {
    return [start, ...[...PORTAL_WAYPOINTS[reverseKey]].reverse(), end];
  }
  return [start, end];
}

export const DEFAULT_MUSIC_BOX_ROOM: CameraFeedId = 'CAM_1A';

/** Habitaciones lejanas aptas para emitir el señuelo sonoro de la caja de música */
export const MUSIC_BOX_DISTANT_ROOMS: CameraFeedId[] = [
  'CAM_1A',
  'CAM_1B',
  'CAM_2A',
  'CAM_3B',
  'CAM_4B',
];

/**
 * Distancia minima en nodos desde cualquier habitacion hasta las puertas de la oficina.
 */
export function getRoomDistanceToDoor(roomId: CameraFeedId): number {
  if (roomId === 'CAM_2B' || roomId === 'CAM_3A') return 0;
  const visited = new Set<RoomId>([roomId]);
  const queue: Array<{ id: RoomId; dist: number }> = [{ id: roomId, dist: 0 }];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of BUILDING_MAP_CONFIG[curr.id].connections) {
      if (next === 'OFFICE') continue;
      if (next === 'CAM_2B' || next === 'CAM_3A') return curr.dist + 1;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push({ id: next, dist: curr.dist + 1 });
      }
    }
  }
  return 99;
}

/**
 * Distancia minima en nodos hasta el nodo de ventilacion (CAM_4A).
 */
export function getRoomDistanceToVent(roomId: CameraFeedId): number {
  if (roomId === 'CAM_4A') return 0;
  const visited = new Set<RoomId>([roomId]);
  const queue: Array<{ id: RoomId; dist: number }> = [{ id: roomId, dist: 0 }];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of BUILDING_MAP_CONFIG[curr.id].connections) {
      if (next === 'OFFICE') continue;
      if (next === 'CAM_4A') return curr.dist + 1;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push({ id: next, dist: curr.dist + 1 });
      }
    }
  }
  return 99;
}

/**
 * Devuelve el siguiente nodo conectado mas corto para viajar desde `from` hasta `destination`
 * sin atravesar paredes ni teletransportarse.
 */
export function getNextRoomToward(
  from: CameraFeedId,
  destination: CameraFeedId,
): CameraFeedId | null {
  if (from === destination) return null;
  const visited = new Set<RoomId>([from]);
  const queue: Array<{ id: CameraFeedId; firstHop: CameraFeedId }> = [];

  for (const next of BUILDING_MAP_CONFIG[from].connections) {
    if (next === 'OFFICE') continue;
    if (next === destination) return next;
    visited.add(next);
    queue.push({ id: next, firstHop: next });
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of BUILDING_MAP_CONFIG[curr.id].connections) {
      if (next === 'OFFICE') continue;
      if (next === destination) return curr.firstHop;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push({ id: next, firstHop: curr.firstHop });
      }
    }
  }

  return null;
}
