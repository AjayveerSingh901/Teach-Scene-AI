import { useRef, useState } from "react";
import { LibraryIcon } from "./library-icons.js";
import type { VideoVersion } from "./render-types.js";

function time(seconds: number) {
  const whole = Math.floor(seconds);
  return String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
}

export function DeliveryPlayer({ version, muted, onMuteChange, onError }: {
  version: VideoVersion;
  muted: boolean;
  onMuteChange: (muted: boolean) => void;
  onError: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(version.durationMs / 1000);
  const [seekable, setSeekable] = useState(false);

  return <div className="delivery-player-frame" ref={stage}>
    <video ref={video} aria-label="Finished explainer" playsInline preload="auto" muted={muted} src={version.streamUrl}
      onLoadedMetadata={event => {
        const actual = event.currentTarget.duration;
        if (Number.isFinite(actual) && actual > 0) { setDuration(actual); setSeekable(true); }
      }}
      onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onVolumeChange={event => onMuteChange(event.currentTarget.muted)}
      onError={() => { setSeekable(false); onError(); }}>
      Your browser does not support MP4 playback.
    </video>
    <span className="delivery-aspect">9:16 · Vertical</span>
    <div className="delivery-transport">
      <input type="range" min={0} max={duration} step={0.01} value={position} disabled={!seekable}
        aria-label="Seek video" aria-valuetext={time(position)} onChange={event => {
          const next = Number(event.currentTarget.value);
          if (video.current) {
            video.current.currentTime = next;
            setPosition(next);
          }
        }} />
      <div className="delivery-time"><span>{time(position)}</span><span>{time(duration)}</span></div>
      <div className="delivery-transport-actions">
        <button className="button" type="button" aria-label={playing ? "Pause video" : "Play video"} onClick={() => {
          if (!video.current) return;
          if (video.current.paused) void video.current.play().catch(onError);
          else video.current.pause();
        }}><LibraryIcon name={playing ? "pause" : "play"} /></button>
        <button className="button" type="button" disabled={!seekable} onClick={() => {
          if (video.current) video.current.currentTime = Math.max(0, video.current.currentTime - 5);
        }} aria-label="Rewind five seconds">−5s</button>
        <button className="button delivery-mute" type="button" aria-pressed={muted} onClick={() => onMuteChange(!muted)}>
          {muted ? "Preview muted" : "Preview audio"}
        </button>
        {document.fullscreenEnabled && <button className="button" type="button" aria-label="Toggle fullscreen" onClick={() => {
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
          else void stage.current?.requestFullscreen().catch(() => {});
        }}><LibraryIcon name="fullscreen" /></button>}
      </div>
    </div>
  </div>;
}
