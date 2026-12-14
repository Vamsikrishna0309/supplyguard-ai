import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => ![401, 403, 404, 422].includes(e?.status) && n < 1,
    },
  },
})

/** GET an API path with caching. Pass null to disable. */
export function useApiQuery(path, opts = {}) {
  return useQuery({ queryKey: [path], queryFn: ({ signal }) => api(path, { signal }), enabled: !!path, ...opts })
}

/** POST/PUT with automatic invalidation of the listed path prefixes. */
export function useApiMutation(fn, { invalidate = [], ...opts } = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    ...opts,
    onSuccess: async (...args) => {
      await Promise.all(invalidate.map((p) => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(p) })))
      opts.onSuccess?.(...args)
    },
  })
}

export const ROLE_LABEL = { admin: 'Director (admin)', planner: 'Supply planner', qa: 'Quality assurance', executive: 'Executive (read-only)' }
