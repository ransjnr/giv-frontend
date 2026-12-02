import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { FunctionArgs, FunctionReference } from 'convex/server';
import { convex as client } from './client';

/*
 * Live data. The dashboard keeps using TanStack Query; this subscribes to the same backend query over one websocket
 * and writes each new answer into the query cache, so screens update the moment a student sends a request or reply.
 * Errors are left to the normal query (which shows them); a subscription that fails just stops updating.
 */

export function useLiveSync<Q extends FunctionReference<'query'>>(query: Q, args: FunctionArgs<Q> | null, queryKey: QueryKey) {
  const qc = useQueryClient();
  const argsKey = args === null ? null : JSON.stringify(args);
  const cacheKey = JSON.stringify(queryKey);

  useEffect(() => {
    if (argsKey === null) return;
    const watch = client.watchQuery(query, JSON.parse(argsKey) as FunctionArgs<Q>);
    return watch.onUpdate(() => {
      try {
        const data = watch.localQueryResult();
        if (data !== undefined) qc.setQueryData(JSON.parse(cacheKey) as QueryKey, data);
      } catch {
        // The regular query reports errors.
      }
    });
  }, [qc, query, argsKey, cacheKey]);
}
