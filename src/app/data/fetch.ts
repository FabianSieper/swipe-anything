/**
 * Fetch layer — HTTP utilities for the data layer.
 */

/**
 * Fetches JSON from a path.
 */
export async function fetchJSON(path: string): Promise<any> {
  const res = await fetch(path, { cache: 'no-store' });

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      if (body && body.error) detail = ' ' + body.error;
    } catch {
      // Ignore
    }
    throw new Error(`${path}: ${res.status}${detail}`);
  }

  return await res.json();
}

/**
 * Posts JSON to a path.
 */
export async function postJSON(path: string, body: any, label: string): Promise<any> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`${label}: ${res.status}`);
  }

  return await res.json();
}
