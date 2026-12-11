type Listener = () => void;
const listeners = new Set<Listener>();

/** Subscribe to "something in the data changed". Returns an unsubscribe function. */
export function onDataChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitDataChange(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch (err) {
      console.error(err);
    }
  }
}
