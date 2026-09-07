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
export async function generateGatewayImage(client: OpenAI, prompt: string) {
  return client.images.generate({
    model: "openai-gpt-image-2",
    prompt,
    size: "1024x1024",
    n: 1,
  });
}
