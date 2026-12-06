import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LibraryIcon } from "./library-icons.js";
import type { VideoVersion } from "./render-types.js";

function time(seconds: number) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function DeliveryPlayer({ version, muted, onMuteChange, playbackRate, onPlaybackRateChange, onError }: {
  version: VideoVersion;
  muted: boolean;
  onMuteChange: (muted: boolean) => void;
  playbackRate: number; onPlaybackRateChange: (rate: number) => void;
  onError: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(version.durationMs / 1000);
  const [seekable, setSeekable] = useState(false);

  useEffect(() => {
    if (video.current) video.current.playbackRate = playbackRate;
  }, [playbackRate]);

  return <div className="delivery-player-frame" ref={stage}>
    <span className="delivery-aspect">9:16 · Vertical</span>
    <div className="delivery-screen">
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
    </div>
    <div className="delivery-transport" role="group" aria-label="Playback controls">
      <button className="delivery-control" type="button" aria-label={playing ? "Pause video" : "Play video"} onClick={() => {
        if (!video.current) return;
        if (video.current.paused) void video.current.play().catch(onError);
        else video.current.pause();
      }}><LibraryIcon name={playing ? "pause" : "play"} /></button>
      <input className="delivery-seek" type="range" min={0} max={duration} step={0.01} value={position} disabled={!seekable}
        style={{ "--played": duration > 0 ? Math.min(100, 100 * position / duration) + "%" : "0%" } as CSSProperties}
        aria-label="Seek video" aria-valuetext={time(position) + " of " + time(duration)} onChange={event => {
          const next = Number(event.currentTarget.value);
          if (video.current) {
            video.current.currentTime = next;
            setPosition(next);
          }
        }} />
      <span className="delivery-time">{time(position)} / {time(duration)}</span>
      <button className="delivery-control" type="button" aria-label="Mute narration" aria-pressed={muted} onClick={() => onMuteChange(!muted)}>
        <LibraryIcon name={muted ? "muted" : "volume"} />
      </button>
      <details className="delivery-options" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={event => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}>
        <summary className="delivery-control" aria-label="Playback options"><LibraryIcon name="more" /></summary>
        <div className="delivery-options-panel">
          <label>Playback speed
            <select className="delivery-speed" value={playbackRate} onChange={event => onPlaybackRateChange(Number(event.target.value))}>
              {speeds.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </label>
          <button className="button" type="button" disabled={!seekable} onClick={() => {
            if (video.current) video.current.currentTime = Math.max(0, video.current.currentTime - 5);
          }}>Rewind five seconds</button>
        </div>
      </details>
      {document.fullscreenEnabled && <button className="delivery-control" type="button" aria-label="Toggle fullscreen" onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void stage.current?.requestFullscreen().catch(() => {});
      }}><LibraryIcon name="fullscreen" /></button>}
    </div>
  </div>;
}
