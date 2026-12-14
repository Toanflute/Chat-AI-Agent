const clients = new Map(); // userId -> Set(res)

export function subscribe(userId, res) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);
  return () => {
    const set = clients.get(userId);
    if (!set) return;
    set.delete(res);
    if (!set.size) clients.delete(userId);
  };
}

export function sendToUser(userId, event, data) {
  const set = clients.get(userId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of [...set]) {
    try { res.write(payload); } catch { set.delete(res); }
  }
}

export function broadcast(event, data, userIds = null) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const targets = userIds ? userIds.map((id) => clients.get(id)).filter(Boolean) : [...clients.values()];
  for (const set of targets) {
    for (const res of [...set]) {
      try { res.write(payload); } catch { set.delete(res); }
    }
  }
}

export function onlineCount() {
  return clients.size;
}

setInterval(() => {
  for (const set of clients.values()) {
    for (const res of set) {
      try { res.write(': ping\n\n'); } catch { set.delete(res); }
    }
  }
}, 25000).unref?.();
