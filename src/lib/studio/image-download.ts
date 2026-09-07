import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP, BlockList } from "node:net";
const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(address, prefix, "ipv4");
export function publicImageAddress(address: string) {
  return isIP(address) === 4 && !blocked.check(address, "ipv4");
}
export async function downloadImage(value: string): Promise<Buffer> {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    isIP(url.hostname)
  )
    throw new Error("Invalid image URL");
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (
    !addresses.length ||
    addresses.some((a) => !publicImageAddress(a.address))
  )
    throw new Error("Invalid image address");
  // Pin the checked IP in the socket lookup; preserve host/SNI and TLS validation.
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        family: 4,
        lookup: (_hostname, _options, callback) =>
          callback(null, addresses[0].address, 4),
        signal: AbortSignal.timeout(30000),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error("Image download failed"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 20971520) {
            req.destroy(new Error("Image too large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}
export function pngBytes(value: Buffer) {
  if (
    value.length > 20971520 ||
    !value.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    throw new Error("Provider must return a PNG image up to 20 MB");
  return value;
}
