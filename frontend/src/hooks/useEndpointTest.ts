import { useCallback, useEffect, useRef, useState } from 'react';
import { getTestToken, s2sUrl } from '../lib/endpoints';

/**
 * Talk to an endpoint from the dashboard.
 *
 * Uses exactly the public protocol a developer's own client would: binary PCM16
 * microphone frames up, binary PCM16 (24 kHz) agent audio down, JSON events for
 * everything else. The only difference is authentication: the dashboard never
 * holds the endpoint key (it is shown once), so it asks for a 10-minute test
 * token instead. The session runs on the owner's own provider keys.
 */

export interface TestLine {
  role: 'user' | 'agent';
  text: string;
  final: boolean;
}

export type TestState = 'idle' | 'connecting' | 'live' | 'ended' | 'error';

export function useEndpointTest() {
  const [state, setState] = useState<TestState>('idle');
  const [lines, setLines] = useState<TestLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nodeRef = useRef<AudioWorkletNode | null>(null);
  const playheadRef = useRef(0);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const outputRateRef = useRef(24000);

  const stopPlayback = () => {
    for (const s of sourcesRef.current) {
      try { s.stop(); } catch { /* already stopped */ }
    }
    sourcesRef.current = [];
    playheadRef.current = 0;
  };

  const teardown = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: 'stop' })); } catch { /* closing */ }
      ws.close();
    }
    stopPlayback();
    if (nodeRef.current) { nodeRef.current.port.onmessage = null; nodeRef.current.disconnect(); nodeRef.current = null; }
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    const ctx = contextRef.current;
    contextRef.current = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
  }, []);

  useEffect(() => teardown, [teardown]);

  /** Agent audio: little-endian PCM16, queued back to back. */
  const play = (data: ArrayBuffer) => {
    const ctx = contextRef.current;
    if (!ctx || data.byteLength < 2) return;
    const pcm = new Int16Array(data);
    const floats = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) floats[i] = pcm[i] / 0x8000;
    const buffer = ctx.createBuffer(1, floats.length, outputRateRef.current);
    buffer.getChannelData(0).set(floats);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, playheadRef.current);
    source.start(startAt);
    playheadRef.current = startAt + buffer.duration;
    sourcesRef.current.push(source);
    source.onended = () => { sourcesRef.current = sourcesRef.current.filter(s => s !== source); };
  };

  const upsertLine = (line: TestLine) => {
    setLines(prev => {
      const last = prev[prev.length - 1];
      // A partial replaces the open line of the same speaker; an empty agent
      // partial means the agent was interrupted and that half sentence is gone.
      if (last && last.role === line.role && !last.final) {
        if (!line.text && !line.final) return prev.slice(0, -1);
        return [...prev.slice(0, -1), line];
      }
      if (!line.text) return prev;
      return [...prev, line];
    });
  };

  const start = useCallback(async (endpointId: string) => {
    teardown();
    setLines([]);
    setError(null);
    setLatencyMs(null);
    setState('connecting');

    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      contextRef.current = ctx;
      const [stream, token] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
        getTestToken(endpointId),
        ctx.audioWorklet.addModule('/audio-processor.js'),
      ]);
      streamRef.current = stream;

      const url = `${s2sUrl()}?token=${encodeURIComponent(token)}&sample_rate=${ctx.sampleRate}`;
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) { play(event.data); return; }
        let msg: { type: string; [k: string]: unknown };
        try { msg = JSON.parse(event.data); } catch { return; }
        if (msg.type === 'ready') {
          const output = msg.output as { sample_rate?: number } | undefined;
          if (output?.sample_rate) outputRateRef.current = output.sample_rate;
          // Only now does audio go up: anything earlier would be dropped.
          const node = new AudioWorkletNode(ctx, 'audio-processor');
          node.port.onmessage = (e: MessageEvent) => {
            if (e.data?.type === 'audio' && ws.readyState === WebSocket.OPEN) ws.send(e.data.buffer);
          };
          ctx.createMediaStreamSource(stream).connect(node);
          // Pulled by the graph, or some browsers never run the worklet. It
          // writes no output, so this plays nothing.
          node.connect(ctx.destination);
          nodeRef.current = node;
          setState('live');
        } else if (msg.type === 'transcript') {
          upsertLine({ role: msg.role as TestLine['role'], text: String(msg.text || ''), final: Boolean(msg.final) });
        } else if (msg.type === 'interrupt') {
          stopPlayback();
        } else if (msg.type === 'latency') {
          setLatencyMs(Number(msg.ms));
        } else if (msg.type === 'error') {
          setError(String(msg.message || 'The session failed.'));
        } else if (msg.type === 'end') {
          setState('ended');
        }
      };
      ws.onclose = () => {
        if (wsRef.current === ws) teardown();
        setState(prev => (prev === 'connecting' ? 'error' : prev === 'live' ? 'ended' : prev));
      };
      ws.onerror = () => setError(prev => prev || 'Could not reach the voice server.');
    } catch (err) {
      teardown();
      setError(err instanceof Error && err.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in the address bar and try again.'
        : err instanceof Error ? err.message : 'Could not start the test.');
      setState('error');
    }
  }, [teardown]);

  const stop = useCallback(() => {
    teardown();
    setState('ended');
  }, [teardown]);

  return { state, lines, error, latencyMs, start, stop };
}
