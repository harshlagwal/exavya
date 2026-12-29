import { useCallback, useEffect, useRef, useState } from "react";

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: "audioinput" | "videoinput";
}

export function useMediaDevices() {
  const [audioInputs, setAudioInputs] = useState<MediaDeviceOption[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceOption[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [selectedCamId, setSelectedCamId] = useState<string>("");
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null);
  const [rmsLevel, setRmsLevel] = useState<number>(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(12).fill(14));
  const [isTestingMic, setIsTestingMic] = useState<boolean>(false);

  const activeAudioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const selectedMicIdRef = useRef<string>("");
  const selectedCamIdRef = useRef<string>("");

  useEffect(() => {
    selectedMicIdRef.current = selectedMicId;
  }, [selectedMicId]);

  useEffect(() => {
    selectedCamIdRef.current = selectedCamId;
  }, [selectedCamId]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!mountedRef.current) return;
      const mics = devices
        .filter((d) => d.kind === "audioinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
          kind: "audioinput" as const,
        }));
      const cams = devices
        .filter((d) => d.kind === "videoinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
          kind: "videoinput" as const,
        }));
      setAudioInputs(mics);
      setVideoInputs(cams);
      if (mics.length > 0 && !mics.some((m) => m.deviceId === selectedMicIdRef.current)) {
        setSelectedMicId(mics[0].deviceId);
      }
      if (cams.length > 0 && !cams.some((c) => c.deviceId === selectedCamIdRef.current)) {
        setSelectedCamId(cams[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, []);

  const stopAudioMonitor = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (activeAudioStreamRef.current) {
      activeAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      activeAudioStreamRef.current = null;
    }
    if (mountedRef.current) {
      setIsTestingMic(false);
      setRmsLevel(0);
      setWaveformBars(Array(12).fill(14));
    }
  }, []);

  const startAudioStream = useCallback(
    async (deviceId?: string): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPermissionError("Browser audio capture is unavailable. You can type your answers.");
        return null;
      }
      // Single active microphone stream guarantee: stop any existing stream first
      stopAudioMonitor();
      setPermissionError(null);
      setDeviceNotice(null);

      try {
        const targetId = deviceId ?? selectedMicIdRef.current;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: targetId
            ? {
                deviceId: { exact: targetId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              }
            : {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
          video: false,
        });

        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return null;
        }

        activeAudioStreamRef.current = stream;
        await refreshDevices();

        const track = stream.getAudioTracks()[0];
        if (track) {
          track.onended = () => {
            if (mountedRef.current) {
              setDeviceNotice(
                "Selected microphone disconnected. Switch device or type your answer.",
              );
            }
            stopAudioMonitor();
          };
        }

        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          if (ctx.state === "suspended") {
            void ctx.resume().catch(() => {});
          }
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);

          const timeData = new Uint8Array(analyser.fftSize);
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!mountedRef.current || !activeAudioStreamRef.current) return;
            analyser.getByteTimeDomainData(timeData);
            let sumSq = 0;
            for (let i = 0; i < timeData.length; i++) {
              const norm = (timeData[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.min(100, Math.round(Math.sqrt(sumSq / timeData.length) * 260));
            setRmsLevel(rms);

            analyser.getByteFrequencyData(freqData);
            const bars = Array.from({ length: 12 }, (_, idx) => {
              const v = freqData[idx * 2] ?? 0;
              return Math.max(14, Math.min(100, Math.round((v / 255) * 100)));
            });
            setWaveformBars(bars);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          // AudioContext optional in headless environments
        }

        return stream;
      } catch {
        if (mountedRef.current) {
          setPermissionError(
            "Microphone permission denied or device busy. Allow mic access or type your answers.",
          );
        }
        return null;
      }
    },
    [refreshDevices, stopAudioMonitor],
  );

  const toggleMicTest = useCallback(async () => {
    if (isTestingMic) {
      stopAudioMonitor();
      return;
    }
    const stream = await startAudioStream();
    if (stream && mountedRef.current) {
      setIsTestingMic(true);
    }
  }, [isTestingMic, startAudioStream, stopAudioMonitor]);

  useEffect(() => {
    mountedRef.current = true;
    void refreshDevices();
    const md = navigator.mediaDevices;
    const onChange = () => {
      void refreshDevices();
    };
    if (md?.addEventListener) {
      md.addEventListener("devicechange", onChange);
    }
    return () => {
      mountedRef.current = false;
      if (md?.removeEventListener) {
        md.removeEventListener("devicechange", onChange);
      }
      stopAudioMonitor();
    };
  }, [refreshDevices, stopAudioMonitor]);

  return {
    audioInputs,
    videoInputs,
    selectedMicId,
    setSelectedMicId,
    selectedCamId,
    setSelectedCamId,
    permissionError,
    deviceNotice,
    rmsLevel,
    waveformBars,
    isTestingMic,
    activeAudioStreamRef,
    refreshDevices,
    startAudioStream,
    stopAudioMonitor,
    toggleMicTest,
  };
}
