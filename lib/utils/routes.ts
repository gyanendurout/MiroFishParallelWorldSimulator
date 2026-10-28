type Query = Readonly<Record<string, string | undefined>>;

function withQuery(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, value);
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

/** `/scenarios/<id>` with optional query (`tab`, `new`, `variantOf`, `world`). */
export const scenarioHref = (id: string, query?: Query): string => withQuery(`/scenarios/${id}`, query);

/** `/runs/<groupId>` with optional query (`replica`, `post`). */
export const runHref = (groupId: string, query?: Query): string => withQuery(`/runs/${groupId}`, query);

/** `/reports/<id>`. */
export const reportHref = (id: string, query?: Query): string => withQuery(`/reports/${id}`, query);
