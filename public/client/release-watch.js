// The document and endpoint carry the same per-build ID, including after a rollback.
export function watchRelease(loaded, onUpdate, page = window) {
  let checking = false;
  async function check() {
    if (!loaded || checking) return;
    checking = true;
    try {
      const response = await page.fetch('/api/release', {
        cache: 'no-store', signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) return;
      const {release} = await response.json();
      if (typeof release === 'string' && /^[a-f0-9-]{36}$/.test(release) && release !== loaded)
        await onUpdate(release);
    } catch {
      // A sleeping device, offline tab or sign-in page can retry on the next check.
    } finally {
      checking = false;
    }
  }
  page.setInterval(check, 10000);
  page.addEventListener('pageshow', check);
  page.addEventListener('online', check);
  page.document.addEventListener('visibilitychange', () => {
    if (page.document.visibilityState === 'visible') check();
  });
  void check();
}

export function resumeForRoom(state, room) {
  const resume = state?.parlorResume;
  if (!room || resume?.room !== room || !/^[a-f0-9]{64}$/.test(resume.previousTicket) ||
      !/^[a-f0-9]{64}$/.test(resume.ticket) || resume.ticket === resume.previousTicket) return null;
  return resume;
}
