-- NestDoor Migration 0004: Doorbell Events, WebRTC Calls, Signaling, Deliveries

-- 21. doorbell_events
CREATE TABLE public.doorbell_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  visitor_name text NOT NULL,
  status public.doorbell_status NOT NULL DEFAULT 'pending',
  acknowledged_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at timestamptz,
  responded_at timestamptz,
  quick_reply_text text,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '5 minutes'),
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX idx_doorbell_idempotency ON public.doorbell_events(session_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_doorbell_property_created ON public.doorbell_events(property_id, created_at DESC);
CREATE INDEX idx_doorbell_session ON public.doorbell_events(session_id);

CREATE TRIGGER trg_doorbell_events_updated_at
  BEFORE UPDATE ON public.doorbell_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 22. calls
CREATE TABLE public.calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  initiator_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  answered_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  call_type public.call_type NOT NULL DEFAULT 'audio',
  status public.call_status NOT NULL DEFAULT 'requesting',
  end_reason text,
  ring_timeout_seconds integer NOT NULL DEFAULT 45,
  max_duration_seconds integer NOT NULL DEFAULT 600,
  ringing_started_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  accepted_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '2 minutes'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_calls_property_created ON public.calls(property_id, created_at DESC);
CREATE INDEX idx_calls_session ON public.calls(session_id);
CREATE INDEX idx_calls_status ON public.calls(status);

CREATE TRIGGER trg_calls_updated_at
  BEFORE UPDATE ON public.calls
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 23. call_participants
CREATE TABLE public.call_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('visitor', 'member')),
  state text NOT NULL DEFAULT 'invited' CHECK (state IN ('invited', 'ringing', 'accepted', 'declined', 'left', 'missed')),
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(call_id, user_id)
);

CREATE INDEX idx_call_participants_user ON public.call_participants(user_id);

-- 24. call_events
CREATE TABLE public.call_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_call_events_call ON public.call_events(call_id, created_at ASC);

-- 25. call_signaling (short-lived SDP/ICE buffer cleaned right after call termination)
CREATE TABLE public.call_signaling (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type text NOT NULL CHECK (signal_type IN ('offer', 'answer', 'ice_candidate', 'ice_restart', 'hangup')),
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_call_signaling_call ON public.call_signaling(call_id, created_at ASC);
CREATE INDEX idx_call_signaling_expires ON public.call_signaling(expires_at);

-- 26. delivery_requests
CREATE TABLE public.delivery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  delivery_type public.delivery_type NOT NULL DEFAULT 'parcel',
  visitor_name text NOT NULL,
  mobile_number text,
  delivery_company text,
  tracking_reference text,
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  photo_attachment_id uuid REFERENCES public.media_attachments(id) ON DELETE SET NULL,
  status public.delivery_status NOT NULL DEFAULT 'requested',
  homeowner_instruction text,
  handled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_delivery_requests_property ON public.delivery_requests(property_id, created_at DESC);
CREATE INDEX idx_delivery_requests_session ON public.delivery_requests(session_id);

CREATE TRIGGER trg_delivery_requests_updated_at
  BEFORE UPDATE ON public.delivery_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 27. delivery_events
CREATE TABLE public.delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_request_id uuid NOT NULL REFERENCES public.delivery_requests(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('visitor', 'member', 'system')),
  status public.delivery_status NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_delivery_events_request ON public.delivery_events(delivery_request_id, created_at ASC);
