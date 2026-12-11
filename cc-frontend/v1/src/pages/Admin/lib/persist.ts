import { useCallback, useState } from "react";

// Admin state that should survive a reload lives in sessionStorage: it lasts
// as long as the tab, so a reload restores it but a fresh tab starts clean.
const PREFIX = "cc-admin:";

function read<T>(key: string): T | undefined {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown) {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (error) {
    // Over quota (e.g. a large import preview): keep it in memory only, and
    // drop the stored copy so a reload can't restore an older value
    console.warn(`Couldn't save admin state "${key}":`, error);
    remove(key);
  }
}

function remove(key: string) {
  try {
    sessionStorage.removeItem(PREFIX + key);
  } catch {
    // Storage unavailable; nothing to remove
  }
}

// Remove every persisted key that starts with the prefix, e.g. a wizard's
export function clearPersisted(keyPrefix: string) {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(PREFIX + keyPrefix))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Storage unavailable; nothing to clear
  }
}

type SetState<T> = (next: T | ((prev: T) => T)) => void;

// useState that's restored after a reload
export function usePersistentState<T>(
  key: string,
  initial: T,
): [T, SetState<T>] {
  const [value, setValue] = useState<T>(() => read<T>(key) ?? initial);
  // Load the stored value when the key changes
  const [loadedKey, setLoadedKey] = useState(key);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setValue(read<T>(key) ?? initial);
  }

  const set: SetState<T> = useCallback(
    (next) =>
      setValue((prev) => {
        const resolved =
          typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        write(key, resolved);
        return resolved;
      }),
    [key],
  );
  return [value, set];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// A form's unsaved edits to a record, kept across reloads. `saved` is the
// form built from the record as the server has it; while nothing is edited the
// form follows it, so a refetch shows up.
export function useDraft<T>(key: string, saved: T) {
  const storageKey = `draft:${key}`;
  const [draft, setDraft] = useState<T | undefined>(() => read<T>(storageKey));
  const [loadedKey, setLoadedKey] = useState(storageKey);
  if (loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    setDraft(read<T>(storageKey));
  }

  const value = draft ?? saved;
  const dirty = draft !== undefined && !same(draft, saved);

  const setValue: SetState<T> = (next) => {
    const resolved =
      typeof next === "function" ? (next as (p: T) => T)(value) : next;
    if (same(resolved, saved)) {
      remove(storageKey);
      setDraft(undefined);
    } else {
      write(storageKey, resolved);
      setDraft(resolved);
    }
  };

  const discard = () => {
    remove(storageKey);
    setDraft(undefined);
  };

  // Set one field
  const field =
    <K extends keyof T>(name: K) =>
    (fieldValue: T[K]) =>
      setValue((prev) => ({ ...prev, [name]: fieldValue }));

  return { value, setValue, field, dirty, discard };
}
