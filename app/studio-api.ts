export class ApiError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
  }
}

export async function readApi<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw new ApiError(data.error?.message ?? "The studio could not complete the request.", data.error?.code);
  return data as T;
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.name === "TimeoutError") return "The server took too long to respond. Try again.";
  return "Could not reach TeachScene AI. Check that the local server is running and try again.";
}
