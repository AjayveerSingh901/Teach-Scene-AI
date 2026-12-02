import {writeFile} from 'node:fs/promises';
import {words} from './timeline.mjs';

export function azureConfig() {
  const speechKey = process.env.AZURE_SPEECH_KEY?.trim();
  const speechRegion = process.env.AZURE_SPEECH_REGION?.trim();
  const voiceModel = process.env.AZURE_SPEECH_VOICE?.trim() || 'en-IN-NeerjaNeural';
  if (!speechKey || !speechRegion) {
    throw new Error('Azure Speech requires AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in .env or the environment.');
  }
  if (!/^[a-z][a-z0-9]+$/i.test(speechRegion)) {
    throw new Error('AZURE_SPEECH_REGION must be the Azure resource region code, such as centralindia.');
  }
  return {speechProvider: 'azure', speechKey, speechRegion, voiceModel};
}

export async function speakAzure(config, narration, outputFile) {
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
  try {
    const result = await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Azure Speech synthesis timed out.')), 60_000);
      synthesizer.speakTextAsync(narration, resolve, () => reject(new Error('Azure Speech could not synthesize this narration.')));
    });
    if (result.reason !== sdk.ResultReason.SynthesizingAudioCompleted) {
      const details = sdk.CancellationDetails.fromResult(result);
      const reason = sdk.CancellationErrorCode[details.errorCode] ?? 'unknown';
      throw new Error('Azure Speech synthesis failed (' + reason + ').');
    }
    if (!result.audioData.byteLength || !marks.length || marks.some(({startMs}) => !Number.isFinite(startMs))) {
      throw new Error('Azure Speech returned incomplete audio or word timing.');
    }
    await writeFile(outputFile, Buffer.from(result.audioData));
    return marks;
  } finally {
    clearTimeout(timeout);
    synthesizer.close();
  }
}
