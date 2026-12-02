using System;
using System.Collections.Generic;
using System.Speech.AudioFormat;
using System.Speech.Synthesis;

public sealed class TeachSceneSpeechMark
{
    public string Text { get; set; }
    public double StartMs { get; set; }
}

public static class TeachSceneLocalNarrator
{
    public static TeachSceneSpeechMark[] Synthesize(string text, string audioPath)
    {
        var marks = new List<TeachSceneSpeechMark>();
        using (var speaker = new SpeechSynthesizer())
        {
            speaker.Rate = -1;
            speaker.SelectVoice("Microsoft David Desktop");
            // Match this fixture voice's native sample rate so SAPI word offsets match the waveform.
            speaker.SetOutputToWaveFile(audioPath, new SpeechAudioFormatInfo(
                16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
            speaker.SpeakProgress += (sender, progress) => marks.Add(new TeachSceneSpeechMark
            {
                Text = progress.Text,
                StartMs = progress.AudioPosition.TotalMilliseconds
            });
            speaker.Speak(text);
        }

        return marks.ToArray();
    }
}
