// localStorage helpers. Every access is guarded: private mode or a full quota must never crash the app.
const OWNER = "uw:owner:";
const GIVER = "uw:giver:";
const GIVER_NAME = "uw:giver-name";
const LISTS = "uw:lists";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: the session still works, it just will not be remembered */
  }
}
function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clean up */
  }
}

export const getOwnerKey = (slug: string) => read(OWNER + slug);
export const setOwnerKey = (slug: string, key: string) => write(OWNER + slug, key);
export const clearOwnerKey = (slug: string) => remove(OWNER + slug);

export const getGiverToken = (slug: string) => read(GIVER + slug);
export const setGiverToken = (slug: string, token: string) => write(GIVER + slug, token);

export const getGiverName = () => read(GIVER_NAME) ?? "";
export const setGiverName = (name: string) => write(GIVER_NAME, name);

export interface RememberedList {
  slug: string;
  title: string;
}

/** Lists this browser owns, newest first, so the home page can offer a way back. */
export function getMyLists(): RememberedList[] {
  try {
    const parsed: unknown = JSON.parse(read(LISTS) ?? "[]");
    return Array.isArray(parsed) ? (parsed as RememberedList[]).filter((l) => l && l.slug && getOwnerKey(l.slug)) : [];
  } catch {
    return [];
  }
}
export function rememberList(list: RememberedList) {
  const others = getMyLists().filter((l) => l.slug !== list.slug);
  write(LISTS, JSON.stringify([list, ...others].slice(0, 5)));
}
