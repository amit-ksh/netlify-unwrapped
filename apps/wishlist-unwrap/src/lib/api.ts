import type {
  AddItemRequest,
  ApiError,
  ClaimRequest,
  ClaimResponse,
  CreateListRequest,
  CreateListResponse,
  DemoResponse,
  ErrorCode,
  GiverListView,
  ItemBase,
  OwnerListView,
  PreviewResponse,
  UploadImageResponse,
  UpdateItemRequest,
} from "../../shared/api";
import { getGiverToken, getOwnerKey, setGiverToken } from "./storage";

export class ApiClientError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, message: string, status: number) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
  }
}

const STATUS_CODES: Record<number, ErrorCode> = {
  400: "bad_request",
  401: "unauthorized",
  404: "not_found",
  409: "already_claimed",
  422: "preview_failed",
  423: "locked",
  429: "rate_limited",
};

type Auth = { owner: string } | { giver: string } | null;

async function request<T>(method: string, path: string, opts: { body?: unknown; auth?: Auth } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth && "owner" in opts.auth) {
    const key = getOwnerKey(opts.auth.owner);
    if (key) headers["X-Owner-Key"] = key;
  } else if (opts.auth) {
    const token = getGiverToken(opts.auth.giver);
    if (token) headers["X-Giver-Token"] = token;
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  } catch {
    throw new ApiClientError("internal", "You seem to be offline. Check your connection and try again.", 0);
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data as Partial<ApiError> | null;
    throw new ApiClientError(err?.error ?? STATUS_CODES[res.status] ?? "internal", err?.message ?? "Something went wrong.", res.status);
  }
  return data as T;
}

export const createList = (body: CreateListRequest) => request<CreateListResponse>("POST", "/lists", { body });
export const createDemo = () => request<DemoResponse>("POST", "/demo");

export const getGiverList = (slug: string) => request<GiverListView>("GET", `/lists/${slug}`, { auth: { giver: slug } });
export const getOwnerList = (slug: string) => request<OwnerListView>("GET", `/lists/${slug}/manage`, { auth: { owner: slug } });
export const unwrapList = (slug: string) => request<OwnerListView>("POST", `/lists/${slug}/unwrap`, { auth: { owner: slug } });

export const addItem = (slug: string, body: AddItemRequest) => request<ItemBase>("POST", `/lists/${slug}/items`, { body, auth: { owner: slug } });
export const updateItem = (slug: string, id: string, body: UpdateItemRequest) => request<ItemBase>("PATCH", `/items/${id}`, { body, auth: { owner: slug } });
export const removeItem = (slug: string, id: string) => request<void>("DELETE", `/items/${id}`, { auth: { owner: slug } });
export const previewLink = (slug: string, url: string) => request<PreviewResponse>("POST", "/preview", { body: { slug, url }, auth: { owner: slug } });

export async function claimItem(slug: string, id: string, body: ClaimRequest): Promise<ClaimResponse> {
  const res = await request<ClaimResponse>("POST", `/items/${id}/claim`, { body, auth: { giver: slug } });
  setGiverToken(slug, res.giverToken);
  return res;
}
export const releaseItem = (slug: string, id: string) => request<void>("DELETE", `/items/${id}/claim`, { auth: { giver: slug } });

export const isApiError = (e: unknown, code?: ErrorCode): e is ApiClientError => e instanceof ApiClientError && (code === undefined || e.code === code);
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** Upload a (pre-downscaled) image; resolves to the same-origin "/api/images/<key>" path. */
export async function uploadImage(slug: string, blob: Blob): Promise<string> {
  const key = getOwnerKey(slug);
  const headers: Record<string, string> = { "Content-Type": blob.type };
  if (key) headers["X-Owner-Key"] = key;
  let res: Response;
  try {
    res = await fetch(`/api/lists/${slug}/images`, { method: "POST", headers, body: blob });
  } catch {
    throw new ApiClientError("internal", "You seem to be offline.", 0);
  }
  const data = (await res.json().catch(() => null)) as (Partial<UploadImageResponse> & Partial<ApiError>) | null;
  if (!res.ok || !data?.imageUrl) throw new ApiClientError(data?.error ?? STATUS_CODES[res.status] ?? "internal", data?.message ?? "Upload failed.", res.status);
  return data.imageUrl;
}
