# WebRTC Audio & Video Calling Guide

## Signaling Workflow

1. Visitor starts an audio or video call via `create_call_request` RPC (`calls` row created in `ringing` state).
2. Authorized property members receive real-time `calls` insert notifications.
3. First member to tap Accept executes `accept_call_atomically` (`FOR UPDATE` row lock) so no two members can accept the same call.
4. Answering member creates an SDP Offer and writes it to `call_signaling`; early ICE candidates are buffered until `setRemoteDescription` completes.
5. Visitor creates an SDP Answer and exchanges ICE candidates over Realtime `call_signaling`.
6. Once `iceConnectionState` reaches `connected`, the call state transitions to `connected` and starts the call timer (default max 10 minutes).
7. On hangup, timeout (default 45s unanswered), or page close, all `MediaStreamTrack`s stop and `call_signaling` rows are purged.

## STUN & Optional TURN

NestDoor uses free STUN (`stun:stun.cloudflare.com:3478`, `stun:stun.l.google.com:19302`) and keeps `VITE_ENABLE_TURN=false` by default to ensure zero operating cost. On symmetric carrier or corporate NATs where peer-to-peer ICE fails, NestDoor automatically displays a clear explanation and offers recorded voice messages, recorded video messages, and text chat.
