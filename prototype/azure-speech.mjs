import {writeFile} from 'node:fs/promises';
import {words} from './timeline.mjs';

export class AzureSpeechError extends Error {
  constructor(reason) {
    super('Azure Speech synthesis failed (' + reason + ').');
    this.reason = reason;
  }
}

export function azureCredentials() {
  const speechKey = process.env.AZURE_SPEECH_KEY?.trim();
  const speechRegion = process.env.AZURE_SPEECH_REGION?.trim();
  if (speechKey && speechRegion && /^[a-z][a-z0-9]+$/i.test(speechRegion)) {
    return {speechKey, speechRegion};
  }
  return null;
}

export function azureConfig() {
  const credentials = azureCredentials();
  if (!credentials) {
    throw new Error('Azure Speech requires AZURE_SPEECH_KEY and a valid AZURE_SPEECH_REGION in the environment.');
  }
  const voiceModel = process.env.AZURE_SPEECH_VOICE?.trim() || 'en-IN-NeerjaNeural';
  return {speechProvider: 'azure', ...credentials, voiceModel};
}

export async function synthesizeAzure(config, narration, signal) {
  signal?.throwIfAborted();
  const {default: sdk} = await import('microsoft-cognitiveservices-speech-sdk');
  const speech = sdk.SpeechConfig.fromSubscription(config.speechKey, config.speechRegion);
  speech.speechSynthesisVoiceName = config.voiceModel;
  speech.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Riff24Khz16BitMonoPcm;
  const synthesizer = new sdk.SpeechSynthesizer(speech, null);
  const marks = [];
  synthesizer.wordBoundary = (_, mark) => {
    if (mark.boundaryType !== sdk.SpeechSynthesisBoundaryType.Word) return;
    for (const word of words(mark.text)) {
      marks.push({...word, startMs: mark.audioOffset / 10_000});
    }
  };
  let timeout;
  let abort;
  try {
    const result = await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, {once: true});
      signal?.throwIfAborted();
      timeout = setTimeout(() => reject(new Error('Azure Speech synthesis timed out.')), 60_000);
      synthesizer.speakTextAsync(narration, resolve, () => reject(new Error('Azure Speech could not synthesize this narration.')));
    });
    signal?.throwIfAborted();
    if (result.reason !== sdk.ResultReason.SynthesizingAudioCompleted) {
      const details = sdk.CancellationDetails.fromResult(result);
      const reason = sdk.CancellationErrorCode[details.errorCode] ?? 'unknown';
      throw new AzureSpeechError(reason);
    }
    if (!result.audioData.byteLength || !marks.length || marks.some(({startMs}) => !Number.isFinite(startMs))) {
      throw new Error('Azure Speech returned incomplete audio or word timing.');
    }
    return {audio: Buffer.from(result.audioData), marks};
  } finally {
    clearTimeout(timeout);
    if (abort) signal?.removeEventListener('abort', abort);
    synthesizer.close();
  }
}

export async function speakAzure(config, narration, outputFile, signal) {
  const {audio, marks} = await synthesizeAzure(config, narration, signal);
  await writeFile(outputFile, audio, {signal});
  return marks;
}
