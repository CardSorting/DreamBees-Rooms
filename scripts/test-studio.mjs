import test from "node:test";
import assert from "node:assert/strict";
import {
  publicImageAddress,
  pngBytes,
  downloadImage,
} from "../src/lib/studio/image-download.ts";
test("provider image URLs cannot target private, reserved, or literal hosts", async () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.1.1",
    "172.16.1.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicImageAddress(ip), false, ip);
  assert.equal(publicImageAddress("8.8.8.8"), true);
  for (const url of [
    "http://example.com/image",
    "https://127.0.0.1/image",
    "https://user:pass@example.com/image",
    "https://example.com:444/image",
  ])
    await assert.rejects(() => downloadImage(url));
});
test("storage accepts bounded PNG output and rejects HTML or oversized output", () => {
  assert.throws(() => pngBytes(Buffer.from("<html>bad gateway</html>")));
  assert.throws(() => pngBytes(Buffer.alloc(20971521)));
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(pngBytes(png), png);
});

const { createGatewayClient, generateGatewayImage } =
  await import("../src/lib/studio/gateway.ts");
test("GALX SDK request preserves the requested gateway, model and image parameters", async () => {
  let calls = 0;
  const client = createGatewayClient("test-key", async (url, options) => {
    calls++;
    assert.equal(String(url), "https://galx.ai/v1/images/generations");
    assert.deepEqual(JSON.parse(options.body), {
      model: "openai-gpt-image-latest",
      response_format: "b64_json",
      output_format: "png",
      prompt: "Room style\nA garden",
      size: "1024x1024",
      n: 1,
    });
    return Response.json({
      created: 1,
      data: [{ url: "https://images.example.com/result.png" }],
    });
  });
  assert.equal(
    (await generateGatewayImage(client, "Room style\nA garden")).data[0].url,
    "https://images.example.com/result.png",
  );
  assert.equal(calls, 1);
});
test("ambiguous provider failures do not automatically retry paid generation", async () => {
  let calls = 0;
  const client = createGatewayClient("test-key", async () => {
    calls++;
    return Response.json(
      { error: { message: "unavailable" } },
      { status: 500 },
    );
  });
  await assert.rejects(() => generateGatewayImage(client, "A garden"));
  assert.equal(calls, 1);
});

test("production route graph cannot import prototype data or simulators", async () => {
  const { readdirSync, readFileSync, existsSync } = await import("node:fs");
  const { resolve, dirname, join } = await import("node:path");
  const root = resolve("src");
  function files(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(join(dir, e.name))
        : /\.[jt]sx?$/.test(e.name)
          ? [join(dir, e.name)]
          : [],
    );
  }
  const pending = files(join(root, "app")),
    seen = new Set();
  const forbidden =
    /\/(?:data\/(?:roomsData|artAssets)|components\/(?:peerSimulator|generationEngine|walletManager|prestigeManager)|services\/taxonomyService)\.[jt]sx?$/;
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.ok(
      !forbidden.test(file),
      `Production imports prototype module: ${file}`,
    );
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g,
    )) {
      const spec = match[1];
      if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
      const base = spec.startsWith("@/")
        ? resolve(root, spec.slice(2))
        : resolve(dirname(file), spec);
      const target = [
        base,
        ...[".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"].map(
          (ext) => base + ext,
        ),
      ].find((p) => /\.[jt]sx?$/.test(p) && existsSync(p));
      if (target) pending.push(target);
    }
  }
  assert.ok(seen.size > 30, "Audit must traverse the route dependencies");
});

test('Worker image downloads reject unsafe URLs and oversized responses without following redirects', async () => {
  const {downloadWorkerImage}=await import('../src/lib/studio/image-download.ts');
  let calls=0;
  const fetcher=async (_url,options)=>{calls++;assert.equal(options.redirect,'error');return new Response('png',{headers:{'content-length':'3'}});};
  for(const url of ['http://example.com/a','https://127.0.0.1/a','https://localhost/a','https://user:pass@example.com/a','https://example.com:444/a'])await assert.rejects(()=>downloadWorkerImage(url,fetcher));
  assert.equal(calls,0);
  assert.equal((await downloadWorkerImage('https://example.com/a',fetcher)).toString(),'png');
  await assert.rejects(()=>downloadWorkerImage('https://example.com/a',async()=>new Response('x',{headers:{'content-length':'20971521'}})),/too large/);
});

const { generationReceipt } = await import('../src/lib/studio/generation-receipt.ts');
const { decodePngBase64 } = await import('../src/lib/studio/image-download.ts');
test('generation receipts discard private fields, provider errors, and future columns', () => {
  const publicRow = generationReceipt({id:'request',user_id:'owner',room_id:'room',prompt:'A garden',status:'unknown',created_at:'2026-09-08',
    effective_prompt:'private room configuration',error:'private upstream credential diagnostic',model:'internal-model',future_private_field:{token:'secret'}});
  assert.deepEqual(Object.keys(publicRow).sort(), ['claimed_at','completed_at','created_at','error','id','parent_id','prompt','room_id','status','user_id']);
  assert.doesNotMatch(JSON.stringify(publicRow), /private|credential|internal-model|secret/);
});
test('inline PNG decoding rejects malformed base64 and non-PNG output', () => {
  for(const value of [undefined,'','a','!!!!','data:image/png;base64,AA==',Buffer.from('<html>bad</html>').toString('base64')]) assert.throws(()=>decodePngBase64(value));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
  assert.deepEqual(decodePngBase64(png.toString('base64')),png);
});
test('the durable generation ID reaches the gateway and failures do not change it or repeat requests', async () => {
  let calls=0;
  const client=createGatewayClient('test-key',async(_url,init)=>{
    calls++;assert.equal(new Headers(init.headers).get('idempotency-key'),'generation-receipt-1');
    return Response.json({error:{code:'temporarily_unavailable',message:'Unavailable'}},{status:503,headers:{'retry-after':'1'}});
  });
  await assert.rejects(()=>generateGatewayImage(client,'A garden','generation-receipt-1'));
  assert.equal(calls,1);
});
