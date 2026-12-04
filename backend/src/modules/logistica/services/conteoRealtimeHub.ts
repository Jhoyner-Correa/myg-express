import { Response } from 'express';

type StreamSubscriber = {
  clientId: string;
  userId: number;
  roleMode: 'pc' | 'mobile';
  res: Response;
};

const sessionSubscribers = new Map<number, Set<StreamSubscriber>>();

function writeSseEvent(res: Response, eventName: string, data: unknown): void {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Conexión cerrada por el cliente
  }
}

export function getConnectedDevicesCount(sesionId: number): number {
  return sessionSubscribers.get(sesionId)?.size || 0;
}

export function getConnectedBreakdown(sesionId: number): { total: number; mobile: number; pc: number } {
  const subs = sessionSubscribers.get(sesionId);
  if (!subs) return { total: 0, mobile: 0, pc: 0 };
  let mobile = 0;
  let pc = 0;
  for (const sub of subs) {
    if (sub.roleMode === 'mobile') mobile += 1;
    else pc += 1;
  }
  return { total: subs.size, mobile, pc };
}

export function subscribeToConteoSession(
  sesionId: number,
  subscriber: StreamSubscriber,
): () => void {
  let set = sessionSubscribers.get(sesionId);
  if (!set) {
    set = new Set();
    sessionSubscribers.set(sesionId, set);
  }
  set.add(subscriber);

  const breakdown = getConnectedBreakdown(sesionId);
  writeSseEvent(subscriber.res, 'connected', {
    sesion_id: sesionId,
    client_id: subscriber.clientId,
    ...breakdown,
  });

  broadcastConteoEvent(sesionId, 'presence', breakdown);

  const heartbeat = setInterval(() => {
    try {
      subscriber.res.write(': keepalive\n\n');
    } catch {
      // Ignorar si ya se cerró
    }
  }, 20_000);
  heartbeat.unref?.();

  return () => {
    clearInterval(heartbeat);
    const currentSet = sessionSubscribers.get(sesionId);
    if (!currentSet) return;
    currentSet.delete(subscriber);
    if (currentSet.size === 0) {
      sessionSubscribers.delete(sesionId);
    } else {
      broadcastConteoEvent(sesionId, 'presence', getConnectedBreakdown(sesionId));
    }
  };
}

export function broadcastConteoEvent(sesionId: number, eventName: string, payload: unknown): void {
  const subs = sessionSubscribers.get(sesionId);
  if (!subs || subs.size === 0) return;

  for (const sub of subs) {
    writeSseEvent(sub.res, eventName, payload);
  }
}
