import { useCallback, useEffect, useRef, useState } from 'react';

export interface PageInfo {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_previous: boolean;
  has_next: boolean;
}

export interface PagedItems<T> {
  items: T[];
  total: number;
  pagination?: PageInfo | null;
  counts?: Record<string, number> | null;
}

export function asPagedItems<T>(result: T[] | PagedItems<T>): PagedItems<T> {
  return Array.isArray(result) ? { items: result, total: result.length } : result;
}

export interface PageRequest {
  page?: number;
  pageSize?: number;
}

export function appendPage(query: URLSearchParams, params?: PageRequest) {
  if (params?.page !== undefined) query.set('page', String(params.page));
  if (params?.pageSize !== undefined) query.set('page_size', String(params.pageSize));
}

export function useDebouncedSearch(value: string) {
  const [search, setSearch] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return search;
}

function usePageSelection(key: string, initialSize: number) {
  const [selection, setSelection] = useState({ key, page: 1 });
  const [pageSize, setSize] = useState(initialSize);
  const page = selection.key === key ? selection.page : 1;
  const setPage = useCallback((next: number) => setSelection({ key, page: next }), [key]);
  useEffect(() => {
    setSelection((previous) => previous.key === key ? previous : { key, page: 1 });
  }, [key]);
  const setPageSize = (size: number) => {
    setSize(size);
    setPage(1);
  };
  return { page, pageSize, setPage, setPageSize };
}

export function usePagedListing<T extends { pagination?: PageInfo | null }>(
  load: (page: number, pageSize: number) => Promise<T>,
  key: string,
  initialSize = 10,
  enabled = true,
  clearOnError = false,
) {
  const { page, pageSize, setPage, setPageSize } = usePageSelection(key, initialSize);
  const [result, setResult] = useState<{ key: string; data: T } | null>(null);
  const data = result?.key === key ? result.data : null;
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>();
  const [loading, setLoading] = useState(enabled);
  const requestState = useRef({ generation: 0, inFlight: false });

  const refresh = useCallback(async (silent = false) => {
    const request = requestState.current;
    if (!enabled || (silent && request.inFlight)) return;
    const id = ++request.generation;
    request.inFlight = true;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const result = await load(page, pageSize);
      if (id === request.generation) {
        setResult({ key, data: result });
        setError(null);
        const actual = result.pagination?.page;
        if (actual !== undefined && actual !== page) setPage(actual);
      }
    } catch (cause) {
      if ((!silent || clearOnError) && id === request.generation) {
        if (clearOnError) setResult(null);
        setError(cause instanceof Error ? cause.message : 'Could not load records.');
        setErrorStatus(
          cause && typeof cause === 'object' && 'statusCode' in cause && typeof cause.statusCode === 'number'
            ? cause.statusCode : undefined,
        );
      }
    } finally {
      if (id === request.generation) {
        request.inFlight = false;
        setLoading(false);
      }
    }
  }, [clearOnError, enabled, key, load, page, pageSize, setPage]);

  useEffect(() => {
    const request = requestState.current;
    void refresh();
    return () => {
      request.generation++;
      request.inFlight = false;
    };
  }, [refresh]);

  const pending = enabled && (loading || Boolean(result && result.key !== key && !error));
  return {
    data: enabled ? data : null, error, errorStatus, loading: pending, refresh,
    clearError: () => setError(null),
    controls: { page: data?.pagination?.page ?? page, pageSize, setPage, setPageSize, loading: pending },
  };
}

/** For already-loaded, bounded catalogs and tables that share client-side filters. */
export function useLocalPagination<T>(items: readonly T[], key = '', initialSize = 10) {
  const selection = usePageSelection(key, initialSize);
  const page = Math.min(selection.page, Math.max(1, Math.ceil(items.length / selection.pageSize)));
  const { setPage } = selection;
  useEffect(() => {
    if (page !== selection.page) setPage(page);
  }, [page, selection.page, setPage]);
  const start = (page - 1) * selection.pageSize;
  return {
    items: items.slice(start, start + selection.pageSize),
    controls: { ...selection, page },
  };
}
