const lockName = (id: string) => `annotation-cast-session-${id}`;
/** Whether any extension page is processing, exporting or deleting this session. */
export async function sessionLocked(id: string): Promise<boolean> {
  const { held } = await navigator.locks.query();
  return !!held?.some((lock) => lock.name === lockName(id));
}
/** Web Locks serialize session mutations across independently opened extension pages. */
export async function withSessionLock<T>(
  id: string,
  operation: () => Promise<T>,
): Promise<T> {
  return navigator.locks.request(
    lockName(id),
    { ifAvailable: true },
    async (lock) => {
      if (!lock)
        throw new Error(
          'This session is being processed in another extension page. Wait for it to finish or cancel there.',
        );
      return operation();
    },
  );
}
