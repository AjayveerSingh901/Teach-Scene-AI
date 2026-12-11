import {setTimeout as wait} from 'node:timers/promises';

export class ProviderHttpError extends Error {
  constructor(host, status, invalidGeminiKey = false, providerCode = undefined) {
    super(host + ' returned HTTP ' + status + '.');
    this.status = status;
    this.providerCode = providerCode;
    this.invalidGeminiKey = invalidGeminiKey;
  }
}

export async function request(url, keyHeader, key, body, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {[keyHeader]: key, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const host = new URL(url).hostname;
    let invalidGeminiKey = false;
    if (host === 'generativelanguage.googleapis.com' && response.status === 400) {
      const body = await response.json().catch(() => null);
      const {details, message} = body?.error ?? {};
      invalidGeminiKey = (Array.isArray(details) && details.some((detail) => detail?.reason === 'API_KEY_INVALID')) ||
        (typeof message === 'string' && /^API key (?:not valid|expired|not found)\b/i.test(message));
    }
    const detail = host === 'api.elevenlabs.io' ? (await response.json().catch(() => null))?.detail : undefined;
    throw new ProviderHttpError(host, response.status, invalidGeminiKey, detail?.code ?? detail?.status);
  }
  return response.json();
}

export async function gemini(config, prompt, schema, signal) {
  const deadline = AbortSignal.timeout(60_000);
  const jobSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const modelUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(config.model) + ':generateContent';
  const payload = {
    contents: [{role: 'user', parts: [{text: prompt}]}],
    generationConfig: {responseMimeType: 'application/json', responseJsonSchema: schema},
  };
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await request(modelUrl, 'x-goog-api-key', config.geminiKey, payload, jobSignal);
      const text = result.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('');
      if (!text) throw new Error('Gemini did not return a storyboard. Check the model configuration.');
      return JSON.parse(text);
    } catch (error) {
      if (!(error instanceof ProviderHttpError) || error.status !== 503 || attempt >= 2) throw error;
      await wait(1_000 * 2 ** attempt, undefined, {signal: jobSignal});
    }
  }
}
