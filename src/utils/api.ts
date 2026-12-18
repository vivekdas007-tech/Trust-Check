export async function readApiJson<T = any>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
      throw new Error(
        `Server returned an unexpected response (HTTP ${response.status}). Please try again.`
      );
    }
    throw new Error(
      contentType.includes('text/html')
        ? 'API endpoint returned HTML instead of JSON. Please check your deployment configuration.'
        : 'Server returned an invalid JSON response.'
    );
  }
}
