export class AccountError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function accountRequest<T>(path = "", method = "GET", payload?: object): Promise<T> {
  const response = await fetch("/api/account" + path, {
    method,
    headers: {"Content-Type": "application/json", "X-StreamVault-Account": "1"},
    body: payload ? JSON.stringify(payload) : undefined,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    const message = Array.isArray(data.message) ? data.message.join(". ") : data.message;
    throw new AccountError(response.status, message || "Request failed. Try again.");
  }
  return data as T;
}
