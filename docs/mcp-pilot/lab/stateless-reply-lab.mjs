// Response mapping only; this fixture makes no network calls.
export async function reportPilotCreate(sendOnce, requestId) {
  try {
    const response = await sendOnce();
    if (response instanceof Response && response.status === 201 && !response.redirected)
      return {outcome:'created',requestId};
    if (response instanceof Response && [401,403].includes(response.status))
      return {outcome:'denied',requestId};
  } catch { /* The server may already have accepted the write. */ }
  return {outcome:'unconfirmed',requestId};
}
