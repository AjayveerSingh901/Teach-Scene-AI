export async function request(url, keyHeader, key, body, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {[keyHeader]: key, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(new URL(url).hostname + ' returned HTTP ' + response.status + '.');
  return response.json();
}

export async function gemini(config, prompt, schema, signal) {
  const result = await request(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(config.model) + ':generateContent',
    'x-goog-api-key', config.geminiKey,
    {
      contents: [{role: 'user', parts: [{text: prompt}]}],
      generationConfig: {responseMimeType: 'application/json', responseJsonSchema: schema},
    },
    signal,
  );
  const text = result.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('');
  if (!text) throw new Error('Gemini did not return a storyboard. Check the model configuration.');
  return JSON.parse(text);
}
