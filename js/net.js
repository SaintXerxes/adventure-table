// Finds the other computer and keeps the line open. PeerJS's free service
// introduces the browsers; afterwards they talk to each other directly.
import { HostSession, PlayerSession, makeCode } from './session.js';

const PREFIX = 'adventure-table-v1-';
// For testing on one computer: ?peer=9000 uses an introduction service there.
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('peer');
const options = local ? { host: location.hostname, port: Number(local), path: '/', secure: false, config: { iceServers: [] } } : {};

let loading;
function loadPeer() {
  return loading ??= new Promise((resolve, reject) => {
    if (!self.RTCPeerConnection) { reject(new Error('unsupported')); return; }
    const s = document.createElement('script');
    s.src = new URL('../vendor/peerjs.min.js', import.meta.url);
    s.onload = () => resolve(self.Peer);
    s.onerror = () => { loading = null; reject(new Error('network')); };
    document.head.append(s);
  });
}
const pause = ms => new Promise(r => setTimeout(r, ms));

function openPeer(Peer, id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, options) : new Peer(options);
    const timer = setTimeout(() => fail(new Error('network')), 15000);
    const fail = err => { clearTimeout(timer); peer.destroy(); reject(err); };
    peer.on('error', fail);
    peer.on('open', () => { clearTimeout(timer); peer.off('error', fail); resolve(peer); });
  });
}
const why = err => err.message === 'unsupported' || err.type === 'browser-incompatible' ? 'unsupported' : err.type ?? 'network';

const wrap = c => ({
  send(msg) { if (c.open) try { c.send(msg); } catch { /* the line just closed; 'close' follows */ } },
  close() { c.close(); },
});

// ---- the DM's side ----

export async function host(store, getImage, on, oldCode) {
  const Peer = await loadPeer().catch(e => { throw new Error(why(e)); });
  let peer, code = oldCode ?? makeCode();
  for (let attempt = 0; !peer; attempt++) {
    try { peer = await openPeer(Peer, PREFIX + code); }
    catch (err) {
      if (err.type !== 'unavailable-id' || attempt > 8) throw new Error(why(err));
      // After a reload the service may need a moment to free our old code.
      if (oldCode && attempt < 5) await pause(2000); else code = makeCode();
    }
  }
  const session = new HostSession(store, getImage, on);
  let ended = false;
  peer.on('connection', c => {
    const conn = wrap(c);
    c.on('open', () => session.connected(conn));
    c.on('data', d => session.receive(conn, d));
    c.on('close', () => session.lost(conn));
    c.on('error', () => session.lost(conn));
  });
  // Without the introduction service nobody new can join, but the game goes on.
  peer.on('disconnected', async () => {
    for (let wait = 1000; !ended && !peer.destroyed && peer.disconnected; wait = Math.min(wait * 2, 30000)) { await pause(wait); if (!ended && peer.disconnected && !peer.destroyed) peer.reconnect(); }
  });
  peer.on('error', err => console.warn('Connection service:', err.type));
  const tick = setInterval(() => session.tick(), 10000);
  return {
    code, session,
    end() { ended = true; clearInterval(tick); session.end(); setTimeout(() => peer.destroy(), 700); },
  };
}

// ---- a player's side ----

export function join(code, name, key, character, on) {
  const session = new PlayerSession({ ...on, refused(why) { over = true; peer?.destroy(); on.refused(why); } }, character);
  let over = false, peer = null, conn = null;

  const attempt = Peer => new Promise((resolve, reject) => {
    openPeer(Peer).then(p => {
      if (over) { p.destroy(); reject(new Error('left')); return; }
      peer = p;
      const c = p.connect(PREFIX + code, { reliable: true });
      let open = false;
      const timer = setTimeout(() => done(new Error('blocked')), 20000);
      const watch = setInterval(() => { if (Date.now() - heard > 45000) done(new Error('lost')); }, 5000);
      let heard = Date.now();
      const done = err => { clearTimeout(timer); clearInterval(watch); p.destroy(); (open ? resolve : reject)(err); };
      p.on('error', err => { if (!open) done(err); });
      c.on('open', () => { open = true; clearTimeout(timer); heard = Date.now(); conn = wrap(c); session.connected(conn, name, key); });
      c.on('data', d => { heard = Date.now(); session.receive(d); });
      c.on('close', () => done(new Error('lost')));
      c.on('error', () => done(new Error('lost')));
    }, reject);
  });

  (async () => {
    let Peer;
    try { Peer = await loadPeer(); } catch (err) { over = true; on.refused(why(err)); return; }
    let wasIn = false, since = Date.now();
    while (!over) {
      let reason;
      try { await attempt(Peer); reason = 'lost'; } catch (err) { reason = err.message === 'blocked' ? 'blocked' : why(err); }
      if (over) return;
      if (session.state !== 'connecting') { wasIn = true; since = Date.now(); }
      session.state = 'connecting';
      // First try: say what is wrong. Later: the DM may be reloading, keep trying.
      if (!wasIn || Date.now() - since > 180000) { over = true; on.refused(reason === 'lost' && wasIn ? 'gone' : reason); return; }
      on.retrying();
      await pause(2500);
    }
  })();

  return {
    session,
    leave() { over = true; session.stop(); conn?.send({ t: 'bye' }); setTimeout(() => peer?.destroy(), 300); },
  };
}
