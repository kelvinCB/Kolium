import { createClient } from '@aws-amplifygen3/backend-client-js';

const path = '/rest/rpc/pilot_create_via_session';
const name = 'pilot_create_via_session';
const blocked = () => new Error('Pilot operation unavailable');

// Local assembly only. Caller binds a verified, short-lived invited session.
// The branch origin must come from trusted deployment configuration.
export function makePilotRpcLab({ expectedOrigin, backendUrl, publishableKey, transport }) {
  const url = new URL(backendUrl);
  if (url.protocol !== 'https:' || url.origin !== expectedOrigin || url.href !== expectedOrigin + '/' ||
      typeof publishableKey !== 'string' || !publishableKey || typeof transport !== 'function') throw blocked();
  return async function createTask({ origin, session, title, fingerprint, requestId }) {
    try {
      if (origin !== expectedOrigin || typeof session !== 'string' ||
        !/^[A-Za-z0-9._~-]{1,4096}$/.test(session)) throw blocked();
      const client = createClient(expectedOrigin, publishableKey, {
        webTokenProvider: () => session,
        global: { fetch: (dest, init) => {
          const to = new URL(dest);
          const headers = new Headers(init?.headers);
          if (to.href !== expectedOrigin + path || init?.method !== 'POST' ||
            headers.get('authorization') !== 'Bearer ' + session ||
            headers.get('apikey') !== publishableKey) throw blocked();
          return transport(to, { ...init, redirect: 'error', credentials: 'omit', cache: 'no-store' });
        } },
      });
      const { data, error } = await client.rpc(name, {
        p_request: requestId, p_title: title, p_fingerprint: fingerprint,
      });
      if (error ||  typeof data !== 'string' || !/^[1-9][0-9]*$/.test(data)) throw blocked();
      return data;
    } catch { throw blocked(); }
  };
}

// Never derive identity from the decoded token. Its decoded expiry is used
// only to shorten retention after the fixed managed backend accepted it.
export function makePilotSessionVerifierLab({expectedOrigin,backendUrl,publishableKey,transport,now=Date.now}) {
  const url=new URL(backendUrl);
  if (url.protocol!=='https:' || url.href!==expectedOrigin+'/' ||
      typeof publishableKey!=='string' || !publishableKey || typeof transport!=='function') throw blocked();
  const verifyPath=expectedOrigin+'/rest/rpc/pilot_verify_invited_session';
  return async ({session,origin})=>{
    try {
      if(origin!==expectedOrigin || typeof session!=='string' || session.length>4096 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(session)) return null;
      const exp=JSON.parse(Buffer.from(session.split('.')[1],'base64url').toString('utf8')).exp;
      if(!Number.isSafeInteger(exp) || exp*1000<=now()) return null;
      const client=createClient(expectedOrigin,publishableKey,{
        webTokenProvider:()=>session,
        global:{fetch:(dest,init)=>{
          const to=new URL(dest), headers=new Headers(init?.headers);
          if(to.href!==verifyPath || init?.method!=='POST' ||
            headers.get('authorization')!=='Bearer '+session || headers.get('apikey')!==publishableKey) throw blocked();
          return transport(to,{...init,redirect:'error',credentials:'omit',cache:'no-store'});
        }},
      });
      const {data,error}=await client.rpc('pilot_verify_invited_session',{});
      if(error || typeof data!=='string' || !data || data.length>256 || exp*1000<=now())return null;
      return {owner:data,origin:expectedOrigin,expiry:exp*1000};
    } catch {return null;}
  };
}
