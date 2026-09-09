import OpenAI from "openai";
export function createGatewayClient(apiKey: string, transport?: typeof fetch) {
  return new OpenAI({
    baseURL: "https://galx.ai/v1",
    apiKey,
    maxRetries: 0,
    timeout: 240000,
    ...(transport ? { fetch: transport } : {}),
  });
}
export async function generateGatewayImage(client: OpenAI, prompt: string, requestId?: string) {
  return client.images.generate({
    model: "openai-gpt-image-latest",
    response_format: "b64_json",
    output_format: "png",
    prompt,
    size: "1024x1024",
    n: 1,
  }, requestId ? { headers: { 'Idempotency-Key': requestId } } : undefined);
}
