/** A tab-local navigation hint, never an access grant. */
export const adminDestinationKey = "vermaak:sign-in-destination";
export type SignInDestination = "/workspace" | "/team" | "/admin";
type NavigationStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function rememberSignInDestination(pathname: string, storage: NavigationStorage) {
  try {
    if (pathname === "/admin") storage.setItem(adminDestinationKey, "/admin");
    else if (pathname !== "/auth" && pathname !== "/") storage.removeItem(adminDestinationKey);
  } catch { /* Sign-in still works when storage is unavailable. */ }
}

export function signInDestination(fallback: SignInDestination, storage: NavigationStorage): SignInDestination {
  if (fallback === "/team") return fallback;
  try { return storage.getItem(adminDestinationKey) === "/admin" ? "/admin" : fallback; }
  catch { return fallback; }
}

export function clearSignInDestination(storage: NavigationStorage) {
  try { storage.removeItem(adminDestinationKey); } catch { /* Optional navigation hint. */ }
}