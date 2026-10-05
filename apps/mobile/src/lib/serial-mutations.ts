/** One writer per activity. A failed save never authorizes a dependent transition. */
export class SerialMutations {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

export async function afterConfirmedSave<T>(save: () => Promise<T | null>, dirty: () => boolean, transition: (saved: T) => Promise<void>): Promise<boolean> {
  const saved = await save();
  if (saved === null || dirty()) return false;
  await transition(saved);
  return true;
}
