import { useSearchParams } from "react-router";

// List filters live in the URL's query string, so a reload, a shared link or
// back/forward keeps them. Values equal to the default are left out.
export function useUrlFilters<T extends Record<string, string>>(defaults: T) {
  const [params, setParams] = useSearchParams();

  const filters = Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [
      key,
      params.get(key) ?? fallback,
    ]),
  ) as T;

  const setFilter = (key: keyof T & string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === defaults[key] || value === "") next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const clearFilters = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.keys(defaults).forEach((key) => next.delete(key));
        return next;
      },
      { replace: true },
    );

  const activeCount = Object.entries(defaults).filter(
    ([key, fallback]) => key !== "q" && filters[key] !== fallback,
  ).length;

  // The current filters as a query string, to keep them when linking between
  // items
  const kept = new URLSearchParams();
  Object.keys(defaults).forEach((key) => {
    const value = params.get(key);
    if (value !== null) kept.set(key, value);
  });
  const search = kept.toString() ? `?${kept.toString()}` : "";

  return { filters, setFilter, clearFilters, activeCount, search };
}
