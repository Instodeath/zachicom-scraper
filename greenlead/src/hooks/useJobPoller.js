import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

/** Polls background jobs app-wide so live refresh works on any tab. */
export function useJobPoller({ onProgress, onDone }) {
  const [progressJob, setProgressJob] = useState(null);
  const trackingRef = useRef({ id: null, status: null });
  const onProgressRef = useRef(onProgress);
  const onDoneRef = useRef(onDone);
  onProgressRef.current = onProgress;
  onDoneRef.current = onDone;

  useEffect(() => {
    let timer;
    async function poll() {
      try {
        const active = await api.getActiveJob();
        if (active) {
          trackingRef.current = { id: active.id, status: active.status };
          setProgressJob(active);
          onProgressRef.current?.(active);
          return;
        }

        const prev = trackingRef.current;
        if (prev.id && ['queued', 'running'].includes(prev.status)) {
          try {
            const final = await api.getJob(prev.id);
            setProgressJob(final);
            onProgressRef.current?.(final);
            onDoneRef.current?.(final);
            trackingRef.current = { id: prev.id, status: final.status };
            setTimeout(() => setProgressJob(null), 4000);
          } catch (_) {
            setProgressJob(null);
            onDoneRef.current?.();
          }
        } else if (!prev.id || !['queued', 'running'].includes(prev.status)) {
          onProgressRef.current?.(null);
        }
        if (!prev.id || !['queued', 'running'].includes(prev.status)) {
          trackingRef.current = { id: null, status: null };
        }
      } catch (_) {}
    }
    poll();
    timer = setInterval(poll, 1500);
    return () => clearInterval(timer);
  }, []);

  return progressJob;
}
