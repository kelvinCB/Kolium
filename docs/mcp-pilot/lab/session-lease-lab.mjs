import { createHash } from 'node:crypto';
const patPattern = /^kolium_pilot_[A-Za-z0-9_-]{32,128}$/;
const fpFor = token => createHash('sha256').update(token).digest('hex');
const denied = () => new Error('Pilot access denied');
function defaultSchedule(ms, expire) {
  const timer = setTimeout(expire,ms);
  timer.unref();
  return () => clearTimeout(timer);
}

export function makeSessionLeaseLab({ enabled = false, expectedOrigin, invitedOwners, verifySession, createTask, now = Date.now, scheduleExpiry = defaultSchedule }) {
  const u = new URL(expectedOrigin);
  if (u.protocol !== 'https:' || u.origin !== expectedOrigin || !invitedOwners.length ||
      typeof verifySession !== 'function' || typeof createTask !== 'function' || typeof scheduleExpiry !== 'function') throw denied();
  const allow = new Set(invitedOwners);
  const leases = new Map();
  const remove = (fp, lease) => {
    if (leases.get(fp) !== lease) return;
    leases.delete(fp);
    lease.session = undefined;
    lease.cancel?.();
  };
  const prune = () => { for (const [fp, lease] of leases) if (lease.until <= now()) remove(fp,lease); };
  return Object.freeze({
    hasActiveLease(token) {
      if (enabled !== true || typeof token !== 'string' || !patPattern.test(token)) return false;
      prune();
      return leases.has(fpFor(token));
    },
    async bind({ fingerprint, providerSession }) {
      if (enabled !== true) throw denied();
      if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)
        || typeof providerSession !== 'string' || providerSession.length > 4096 || !providerSession) throw denied();
      const verified = await verifySession({ session: providerSession, origin: expectedOrigin });
      if (!verified || verified.origin !== expectedOrigin || !allow.has(verified.owner)
        || !Number.isFinite(verified.expiry) || verified.expiry <= now()) throw denied();
      prune();
      if (leases.has(fingerprint) || leases.size >= 30) throw denied();
      const lease = { session: providerSession, until: Math.min(verified.expiry, now() + 300_000) };
      leases.set(fingerprint, lease);
      try {
        lease.cancel = scheduleExpiry(Math.max(0,lease.until-now()),()=>remove(fingerprint,lease));
      } catch {
        remove(fingerprint,lease);
        throw denied();
      }
    },
    async create({ token, title, requestId }) {
      if (enabled !== true) throw denied();
      if (typeof token !== 'string' || !patPattern.test(token)
        || typeof title !== 'string' || !title.trim() || title.length > 500
        || typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw denied();
      prune();
      const fingerprint = fpFor(token), lease = leases.get(fingerprint);
      if (!lease) throw denied();
      // The adapter is single-purpose; the database derives the owner from the
      // verified provider session and independently locks/checks the PAT row.
      try {
        const result = await createTask({ session: lease.session, origin: expectedOrigin,
          fingerprint, title: title.trim(), requestId });
        if (typeof result !== 'string' || !/^[1-9][0-9]*$/.test(result)) throw denied();
        return { taskId: result };
      } catch { throw denied(); }
    },
  });
}
