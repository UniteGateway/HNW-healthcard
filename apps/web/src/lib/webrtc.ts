'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from './realtime';

export type CallState = 'idle' | 'media' | 'waiting' | 'connecting' | 'connected' | 'failed' | 'ended';
interface Signal { consultId: string; type: 'join' | 'offer' | 'answer' | 'ice' | 'leave' | 'media'; data: unknown; from: 'patient' | 'doctor' }

/**
 * Browser-to-browser call for one teleconsultation. The doctor's browser makes the offer; the patient's answers.
 * Connection set-up travels over the authenticated HNW socket (relayed only between the two participants);
 * audio and video go directly between the browsers, encrypted by WebRTC (DTLS-SRTP).
 */
export function useWebRtcCall(opts: { consultId: string; role: 'patient' | 'doctor'; video: boolean; enabled: boolean; iceServers?: RTCIceServer[] }) {
  const { consultId, role, video, enabled, iceServers } = opts;
  const [state, setState] = useState<CallState>('idle');
  const [error, setError] = useState('');
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [remoteMedia, setRemoteMedia] = useState<{ mic: boolean; cam: boolean }>({ mic: true, cam: video });
  const pc = useRef<RTCPeerConnection | null>(null);
  const pending = useRef<RTCIceCandidateInit[]>([]);
  const localRef = useRef<MediaStream | null>(null);

  const send = useCallback((type: Signal['type'], data: unknown = null) => { getSocket()?.emit('call-signal', { consultId, type, data }); }, [consultId]);

  const newPeer = useCallback(() => {
    pc.current?.close();
    const p = new RTCPeerConnection({ iceServers: iceServers ?? [{ urls: 'stun:stun.l.google.com:19302' }] });
    pending.current = [];
    localRef.current?.getTracks().forEach((t) => p.addTrack(t, localRef.current!));
    p.onicecandidate = (e) => { if (e.candidate) send('ice', e.candidate.toJSON()); };
    p.ontrack = (e) => setRemote(e.streams[0] ?? new MediaStream([e.track]));
    p.onconnectionstatechange = () => {
      if (p.connectionState === 'connected') setState('connected');
      else if (p.connectionState === 'failed') setState('failed');
      else if (p.connectionState === 'disconnected') setState('waiting');
    };
    pc.current = p;
    return p;
  }, [iceServers, send]);

  const offer = useCallback(async () => {
    const p = newPeer();
    setState('connecting');
    await p.setLocalDescription(await p.createOffer());
    send('offer', p.localDescription);
  }, [newPeer, send]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const s = getSocket();
    const onSignal = async (m: Signal) => {
      if (m.consultId !== consultId || cancelled) return;
      try {
        if (m.type === 'join') {
          if (role === 'doctor') await offer();
          else if (!(m.data as { reply?: boolean } | null)?.reply) send('join', { reply: true });
        } else if (m.type === 'offer' && role === 'patient') {
          const p = newPeer();
          setState('connecting');
          await p.setRemoteDescription(m.data as RTCSessionDescriptionInit);
          for (const c of pending.current.splice(0)) await p.addIceCandidate(c);
          await p.setLocalDescription(await p.createAnswer());
          send('answer', p.localDescription);
        } else if (m.type === 'answer' && role === 'doctor' && pc.current) {
          await pc.current.setRemoteDescription(m.data as RTCSessionDescriptionInit);
          for (const c of pending.current.splice(0)) await pc.current.addIceCandidate(c);
        } else if (m.type === 'ice') {
          if (pc.current?.remoteDescription) await pc.current.addIceCandidate(m.data as RTCIceCandidateInit);
          else pending.current.push(m.data as RTCIceCandidateInit);
        } else if (m.type === 'media') {
          setRemoteMedia(m.data as { mic: boolean; cam: boolean });
        } else if (m.type === 'leave') {
          pc.current?.close();
          pc.current = null;
          setRemote(null);
          setState('waiting');
        }
      } catch (e) {
        setError((e as Error).message);
      }
    };
    s?.on('call-signal', onSignal);
    (async () => {
      setState('media');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t use a microphone or camera here (it needs a secure https page).');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        localRef.current = stream;
        setLocal(stream);
      } catch (e) {
        setError((e as Error).name === 'NotAllowedError' ? 'Microphone or camera access was blocked. Allow it in your browser’s site settings, or use the chat.' : (e as Error).message);
      }
      if (cancelled) return;
      setState('waiting');
      send('join');
    })();
    const onUnload = () => send('leave');
    window.addEventListener('beforeunload', onUnload);
    return () => {
      cancelled = true;
      window.removeEventListener('beforeunload', onUnload);
      s?.off('call-signal', onSignal);
      send('leave');
      pc.current?.close();
      pc.current = null;
      localRef.current?.getTracks().forEach((t) => t.stop());
      localRef.current = null;
      setLocal(null);
      setRemote(null);
      setState('ended');
    };
  }, [enabled, consultId, role, video, offer, newPeer, send]);

  const setTrack = useCallback((kind: 'audio' | 'video', on: boolean, other: boolean) => {
    localRef.current?.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on; });
    send('media', kind === 'audio' ? { mic: on, cam: other } : { mic: other, cam: on });
  }, [send]);

  return { state, error, local, remote, remoteMedia, setTrack, retry: () => (role === 'doctor' ? offer() : send('join')) };
}
