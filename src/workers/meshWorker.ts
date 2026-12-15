import type { MeshGeometryData, ModifierItem } from '../types/studio';
import { evaluateModifierStack } from '../engine/modifiers';

export interface MeshWorkerRequest {
  id: string;
  objectId: string;
  baseGeometry: MeshGeometryData;
  modifiers: ModifierItem[];
}

export interface MeshWorkerResponse {
  id: string;
  objectId: string;
  resultGeometry: MeshGeometryData;
}

self.onmessage = (event: MessageEvent<MeshWorkerRequest>) => {
  const { id, objectId, baseGeometry, modifiers } = event.data;
  const resultGeometry = evaluateModifierStack(baseGeometry, modifiers);
  const response: MeshWorkerResponse = {
    id,
    objectId,
    resultGeometry,
  };
  self.postMessage(response);
};
