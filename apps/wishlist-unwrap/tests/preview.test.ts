import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));
vi.mock("node:http", () => ({ request: mocks.request }));

beforeEach(() => {
  mocks.lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  mocks.request.mockReset();
});

type Receive = (response: Readable & { statusCode: number; headers: Record<string, string> }) => void;

function page(status: number, headers: Record<string, string>, chunks: Buffer[] = []) {
  return (_url: URL, options: { lookup: (host: string, opts: object, done: (...args: unknown[]) => void) => void }, receive: Receive) => {
    const pinned = vi.fn();
    options.lookup("shop.example", {}, pinned);
    expect(pinned).toHaveBeenCalledWith(null, "93.184.216.34", 4);
    const response = Object.assign(Readable.from(chunks), { statusCode: status, headers });
    return Object.assign(new EventEmitter(), { end: () => receive(response) });
  };
}

test("pins the validated address and extracts public product metadata", async () => {
  const { fetchPreview } = await import("../server/preview.ts");
  const html = `
    <meta content='Tea &amp; Biscuits' property='og:title'>
    <meta property="og:image" content="/images/tea.jpg">
    <script type="application/ld+json">{"@graph":[{"@type":"Product","offers":{"price":"19.95","priceCurrency":"USD"}}]}</script>
  `;
  mocks.request.mockImplementation(page(200, { "content-type": "text/html" }, [Buffer.from(html)]));
  await expect(fetchPreview("http://shop.example/tea")).resolves.toEqual({
    title: "Tea & Biscuits", imageUrl: "http://shop.example/images/tea.jpg", priceText: "USD 19.95",
  });
  expect(mocks.lookup).toHaveBeenCalledTimes(1);
});

test("blocks non-public IPs, including mixed DNS answers and redirected destinations", async () => {
  const { fetchPreview } = await import("../server/preview.ts");
  for (const url of ["http://127.1", "http://169.254.169.254", "http://[::ffff:10.0.0.1]", "http://[fe80::1]", "file:///private"]) {
    await expect(fetchPreview(url)).rejects.toThrow();
  }
  mocks.lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }, { address: "192.168.1.1", family: 4 }]);
  await expect(fetchPreview("http://shop.example")).rejects.toThrow();
  expect(mocks.request).not.toHaveBeenCalled();

  mocks.request.mockImplementationOnce(page(302, { location: "http://[::1]/" }));
  await expect(fetchPreview("http://shop.example")).rejects.toThrow();
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

test("limits streamed bytes and the number of redirects", async () => {
  const { fetchPreview } = await import("../server/preview.ts");
  mocks.request.mockImplementationOnce(page(200, { "content-type": "text/html" }, [Buffer.alloc(1_000_001)]));
  await expect(fetchPreview("http://shop.example")).rejects.toThrow(/large/i);

  mocks.request.mockClear().mockImplementation(page(302, { location: "/redirect" }));
  await expect(fetchPreview("http://shop.example")).rejects.toThrow(/redirect/i);
  expect(mocks.request).toHaveBeenCalledTimes(4);
});
