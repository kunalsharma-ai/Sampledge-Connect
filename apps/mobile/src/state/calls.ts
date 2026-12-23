import { sendCallAction, uuidv7 } from '@sampledge/contracts';
import type {
  Call,
  CallJoin,
  CallMedia,
  CallOutcome,
  CallRingingEvent,
  CallsConfig,
} from '@sampledge/contracts';
import { Emitter } from '../lib/emitter';
import type { PendingFileInput } from '../db/store';
import type { RealtimeClient } from '../sync/realtime';
import { TransportError, type ApiTransport } from '../sync/transport';

/** The call you are in on this device, with what the media layer needs to connect. */
export interface CurrentCall {
  call: Call;
  join: CallJoin;
  /** Media you chose when starting or answering. */
  media: CallMedia;
}

export interface CallsState {
  /** Null until loaded (or when there is no server). */
  config: CallsConfig | null;
  /** Live calls by conversation id. */
  live: Record<string, Call>;
  /** A call ringing for you right now. */
  incoming: CallRingingEvent | null;
  /** A call that rang here and nobody answered (for the "Missed call" notice). */
  missed?: CallRingingEvent | null;
  current: CurrentCall | null;
  /** Dialling or answering, before the call screen opens (shown at once, can be hung up). */
  pending?: PendingCall | null;
  /** Why the last call action failed, for the UI to show once. */
  error: string | null;
  /**
   * My last one-to-one call wasn't picked up or couldn't connect: the status screen with its
   * voice announcement (docs/call-status.md).
   */
  outcome?: CallOutcomeState | null;
}

export interface PendingCall {
  kind: 'start' | 'answer';
  conversationId: string | null;
  callerId?: string;
  callerName?: string;
}

/** Why the media server closed the call on this phone. */
export type ClosedReason = 'ended' | 'removed' | 'elsewhere';

export interface CallOutcomeState {
  /** The call id (or a local id): announced once. */
  key: string;
  outcome: CallOutcome;
  conversationId: string;
  media: CallMedia;
  /** The call, when the caller may leave a voice message for it. */
  voicemailCallId?: string;
}

/** Why a one-to-one call I started ended without an answer, if it did. */
export function unansweredFor(call: Call, me: string): CallOutcome | null {
  if (call.startedBy !== me || call.status !== 'ended') return null;
  return call.unanswered ?? null;
}

/** This phone, so a repeated accept from here isn't taken for another device. */
const DEVICE_ID = `phone-${uuidv7()}`;

/** The server's own answer (call over, not allowed), as opposed to a request that got lost. */
const isFinalAnswer = (e: unknown) => e instanceof TransportError && !e.retryable && !e.isAuth;

/** How long to ring: counted on this phone's clock, which may not match the server's. */
function ringMs(e: CallRingingEvent, now: number): number {
  return e.ringForMs ?? new Date(e.expiresAt).getTime() - now;
}

/**
 * Call signalling for this device: which calls are live, ringing, and the one you are in.
 * Media itself goes straight to the self-hosted SFU; this class only talks to the API.
 * Calls need a connection, so nothing here is queued offline.
 */
export class CallController {
  readonly events = new Emitter<{ change: CallsState }>();
  private _state: CallsState = {
    config: null,
    live: {},
    incoming: null,
    current: null,
    error: null,
  };
  /** Every call ringing here, oldest first; the first one is shown (`state.incoming`). */
  private rings: { e: CallRingingEvent; timer: ReturnType<typeof setTimeout> }[] = [];
  /** Rings I answered or declined here, with when: a late event must not ring them again. */
  private handled = new Map<string, number>();
  /** Calls that ended: a late update or answer must not bring them back. */
  private ended = new Map<string, Call>();
  /** The dial or answer under way. Hanging up on it marks it cancelled. */
  private op: { cancelled: boolean } | null = null;
  private unsubs: (() => void)[] = [];

  constructor(
    private readonly api: ApiTransport,
    private readonly selfId: string,
    private readonly now: () => number = Date.now,
  ) {}

  get state(): CallsState {
    return this._state;
  }

  attach(realtime: RealtimeClient): void {
    this.unsubs.push(
      realtime.events.on('callRinging', (e) => this.ring(e)),
      realtime.events.on('callUpdated', (c) => this.applyCall(c)),
      realtime.events.on('callRingStop', (e) => {
        // Declined on another of my devices (declines hidden from callers): stop here.
        this.clearRing(e.callId);
      }),
    );
  }

  stop(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.cancelPending();
    for (const r of [...this.rings]) this.clearRing(r.e.call.callId);
  }

  /**
   * Reloads config, live calls and what is ringing (after connecting or returning to the app),
   * so nothing missed while offline leaves a dead call on screen or a ringing one unseen.
   */
  async refresh(): Promise<void> {
    const before = this.rings.map((r) => r.e.call.callId);
    try {
      const [config, calls, ringing] = await Promise.all([
        this.api.callsConfig(),
        this.api.activeCalls(),
        this.api.ringingCalls?.().catch(() => null) ?? null,
      ]);
      const live: Record<string, Call> = {};
      for (const c of calls)
        if (c.status === 'live' && !this.ended.has(c.callId)) live[c.conversationId] = c;
      this.patch({ config, live });
      // A ringing call that ended or was answered while we were away stops ringing.
      const still = new Set((ringing ?? calls.map((call) => ({ call }))).map((r) => r.call.callId));
      for (const id of before) if (!still.has(id)) this.clearRing(id);
      for (const e of ringing ?? []) if (!this.handled.has(e.call.callId)) this.ring(e);
      const cur = this._state.current;
      if (cur) {
        const now = calls.find((c) => c.callId === cur.call.callId);
        this.applyCall(now ?? (await this.api.getCall(cur.call.callId)));
      }
    } catch {
      // Calls stay hidden until the server answers.
    }
  }

  /** Starts a call in a conversation, or joins the one already live there. */
  async start(conversationId: string, media: CallMedia): Promise<CurrentCall | null> {
    // A second tap while dialling, or on the call I'm already in.
    if (this.op) return null;
    const mine = this._state.current;
    if (mine?.call.conversationId === conversationId) return mine;
    this.patch({ outcome: null });
    let failed = false;
    const cur = await this.enter(
      { kind: 'start', conversationId },
      () =>
        this.api.startCall(conversationId, media, DEVICE_ID).catch((err: unknown) => {
          // This phone couldn't reach the call server: "Connection failed".
          failed =
            err instanceof TransportError && (err.kind === 'network' || err.code === 'UNAVAILABLE');
          throw err;
        }),
      media,
    );
    if (failed && !cur) {
      this.patch({
        error: null,
        outcome: { key: `failed-${this.now()}`, outcome: 'failed', conversationId, media },
      });
      return null;
    }
    return cur;
  }

  /** Hangs up before the call screen opened. */
  cancelPending(): void {
    if (!this.op) return;
    this.op.cancelled = true;
    this.op = null;
    this.patch({ pending: null });
  }

  /**
   * The call couldn't connect from this phone ('failed'), or dropped and couldn't be rejoined
   * ('disconnected'). One-to-one calls show the status screen; others just close.
   */
  connectionLost(kind: 'failed' | 'disconnected'): void {
    const cur = this._state.current;
    if (!cur) return;
    this.patch({
      current: null,
      outcome: {
        key: `lost-${cur.call.callId}`,
        outcome: kind,
        conversationId: cur.call.conversationId,
        media: cur.call.media,
      },
    });
    void this.act(cur.call.callId, 'leave');
  }

  dismissOutcome(): void {
    if (this._state.outcome) this.patch({ outcome: null });
  }

  /** Marks a voice message left for me as played (on all my devices). */
  async voicemailListened(callId: string): Promise<void> {
    await this.api.voicemailListened?.(callId);
  }

  /**
   * Uploads a recorded voice clip and leaves it as the voice message for an unanswered call
   * (docs/call-status.md → Voicemail). Throws with the server's reason when it can't.
   */
  async leaveVoicemail(
    callId: string,
    conversationId: string,
    clip: PendingFileInput,
  ): Promise<void> {
    if (!this.api.leaveVoicemail) throw new Error('Voice messages need the server');
    const a = await this.api.uploadFile(
      {
        conversationId,
        fileName: clip.fileName,
        mimeType: clip.mimeType,
        sizeBytes: clip.sizeBytes,
        recording: 'voice',
        ...(clip.durationMs ? { durationMs: clip.durationMs } : {}),
      },
      clip.localUri,
    );
    await this.api.leaveVoicemail(callId, {
      attachmentId: a.attachmentId,
      clientMessageId: uuidv7(),
    });
  }

  /** Joins a live call. A voice call never starts the camera, whatever was asked. */
  async join(callId: string, media: CallMedia): Promise<CurrentCall | null> {
    if (this.op) return null;
    const mine = this._state.current;
    if (mine?.call.callId === callId) return mine;
    const conversationId =
      Object.values(this._state.live).find((c) => c.callId === callId)?.conversationId ?? null;
    return this.enter(
      { kind: 'answer', conversationId },
      () => this.api.joinCall(callId, { device: DEVICE_ID }),
      media,
    );
  }

  /** Switches the call you are in between voice and video, for everyone. */
  async switchMedia(media: CallMedia): Promise<boolean> {
    const cur = this._state.current;
    if (!cur || !this.api.switchCallMedia) return false;
    try {
      this.applyCall(await this.api.switchCallMedia(cur.call.callId, media));
      return true;
    } catch (err) {
      this.patch({ error: describe(err) });
      return false;
    }
  }

  /** "Add people": rings more people into the call you are in. */
  async invite(userIds: readonly string[]): Promise<boolean> {
    const cur = this._state.current;
    if (!cur || !userIds.length || !this.api.inviteToCall) return false;
    try {
      this.applyCall(await this.api.inviteToCall(cur.call.callId, userIds));
      return true;
    } catch (err) {
      this.patch({ error: describe(err) });
      return false;
    }
  }

  /** Mutes someone or takes them out of the call (whoever started it, or moderators). */
  async moderate(userId: string, action: 'mute' | 'remove'): Promise<boolean> {
    const cur = this._state.current;
    if (!cur || !this.api.moderateCall) return false;
    try {
      this.applyCall(await this.api.moderateCall(cur.call.callId, userId, action));
      return true;
    } catch (err) {
      this.patch({
        error:
          err instanceof TransportError && err.code === 'FORBIDDEN' ? err.message : describe(err),
      });
      return false;
    }
  }

  /** Answers the ringing call (`callId`: that one, when several ring). */
  async accept(media?: CallMedia, callId?: string): Promise<CurrentCall | null> {
    const inc = this.ringOf(callId);
    // A second tap: the first one is already connecting.
    if (!inc || this.op) return null;
    const id = inc.call.callId;
    const until = this.now() + ringMs(inc, this.now());
    this.handled.set(id, this.now());
    this.clearRing(id);
    let lost = false;
    const cur = await this.enter(
      {
        kind: 'answer',
        conversationId: inc.conversationId,
        callerId: inc.callerId,
        ...(inc.caller?.name ? { callerName: inc.caller.name } : {}),
      },
      () =>
        this.api.joinCall(id, { answer: true, device: DEVICE_ID }).catch((err: unknown) => {
          lost = !isFinalAnswer(err);
          throw err;
        }),
      media ?? inc.media,
    );
    // The accept didn't get through: let it ring on, so it can be answered again.
    if (!cur && lost && until > this.now() && !this.ended.has(id)) {
      this.handled.delete(id);
      this.ring(inc);
    }
    return cur;
  }

  async decline(callId?: string): Promise<void> {
    const inc = this.ringOf(callId);
    if (!inc) return;
    this.handled.set(inc.call.callId, this.now());
    this.clearRing(inc.call.callId);
    await this.act(inc.call.callId, 'decline');
  }

  private ringOf(callId?: string): CallRingingEvent | null {
    if (!callId) return this._state.incoming;
    return this.rings.find((r) => r.e.call.callId === callId)?.e ?? null;
  }

  /** Signing out: hang up first, while the server still knows this phone. */
  async hangUpForSignOut(): Promise<void> {
    this.cancelPending();
    await Promise.race([this.leave(), new Promise((r) => setTimeout(r, 2000))]);
  }

  /**
   * The media server closed the call here: it ended, I was taken out, or I joined it on
   * another device. The call record says which outcome to show.
   */
  async closed(why: ClosedReason): Promise<void> {
    const cur = this._state.current;
    if (!cur) return;
    const id = cur.call.callId;
    if (why !== 'elsewhere')
      await this.api.getCall(id).then(
        (c) => this.applyCall(c),
        () => undefined,
      );
    if (this._state.current?.call.callId !== id) return;
    this.patch({
      current: null,
      error:
        why === 'elsewhere'
          ? 'You joined this call on another device.'
          : why === 'removed'
            ? 'You were taken out of the call.'
            : null,
    });
  }

  /** Leaves the call you are in (it keeps going for the others). */
  async leave(): Promise<void> {
    const cur = this._state.current;
    if (!cur) return;
    this.patch({ current: null });
    await this.act(cur.call.callId, 'leave');
  }

  /** Ends the call for everyone (the caller, or a conversation owner or moderator). */
  async endForAll(): Promise<void> {
    const cur = this._state.current;
    if (!cur) return;
    this.patch({ current: null });
    await this.act(cur.call.callId, 'end');
  }

  /**
   * Jitsi calls: "still in the call", every JITSI_PRESENCE_EVERY_SECONDS while the call screen
   * is open. The Jitsi server doesn't report who is in a room, so a phone that stops sending
   * this is marked as having left.
   */
  async presence(): Promise<void> {
    const cur = this._state.current;
    if (!cur || cur.join.engine !== 'jitsi') return;
    try {
      this.applyCall(await this.api.callAction(cur.call.callId, 'presence'));
    } catch {
      // Offline for a moment: the next one catches up.
    }
  }

  /**
   * A fresh token when the old one expired or the connection dropped mid-call. The call stays
   * the same on screen: the media layer reconnects its own room with it.
   */
  async rejoin(): Promise<CallJoin | null> {
    const id = this._state.current?.call.callId;
    if (!id) return null;
    try {
      const { call, join } = await this.api.joinCall(id, { device: DEVICE_ID });
      this.applyCall(call);
      return this._state.current?.call.callId === id ? join : null;
    } catch (err) {
      // The call ended while this phone was offline: close it instead of trying again.
      if (isFinalAnswer(err)) await this.closed('ended');
      return null;
    }
  }

  /** A push for a ringing call was opened: ring here if it is still ringing for you. */
  async openFromPush(
    callId: string,
    extra: Pick<CallRingingEvent, 'kind' | 'group'> = {},
  ): Promise<void> {
    try {
      const call = await this.api.getCall(callId);
      const me = call.participants.find((p) => p.userId === this.selfId);
      if (call.status === 'live' && me?.state === 'ringing')
        this.ring({
          call,
          callerId: call.startedBy,
          conversationId: call.conversationId,
          media: call.media,
          expiresAt: new Date(this.now() + 30_000).toISOString(),
          ringForMs: 30_000,
          ...extra,
        });
      else this.applyCall(call);
    } catch {
      // The call is gone or not ours: nothing to show.
    }
  }

  /**
   * Starts or stops recording the call you are in (anyone joined may). Everyone in the call
   * sees the Recording indicator from the call record; the file arrives in the chat later.
   */
  async setRecording(on: boolean): Promise<boolean> {
    const cur = this._state.current;
    if (!cur) return false;
    try {
      const id = cur.call.callId;
      this.applyCall(await (on ? this.api.startCallRecording(id) : this.api.stopCallRecording(id)));
      return true;
    } catch (err) {
      // The server says exactly why recording is not allowed (turned off, not set up, not joined).
      this.patch({
        error:
          err instanceof TransportError && err.code === 'FORBIDDEN' ? err.message : describe(err),
      });
      return false;
    }
  }

  /** Turns a clip of my own speech in the current call into text (empty when nothing heard). */
  async transcribeCaption(clip: Blob): Promise<string> {
    const cur = this._state.current;
    if (!cur) return '';
    return (await this.api.transcribeCaption(cur.call.callId, clip)).text.trim();
  }

  /** Admits or denies a guest waiting in the lobby of the call you are in. */
  async decideGuest(guestId: string, decision: 'admit' | 'deny'): Promise<boolean> {
    const cur = this._state.current;
    if (!cur) return false;
    try {
      this.applyCall(await this.api.lobbyDecision(cur.call.callId, guestId, decision));
      return true;
    } catch (err) {
      // Someone else answered first: the next call:updated shows the outcome.
      if (err instanceof TransportError && err.code === 'CONFLICT') {
        void this.api.getCall(cur.call.callId).then(
          (c) => this.applyCall(c),
          () => undefined,
        );
        return false;
      }
      this.patch({ error: err instanceof TransportError ? err.message : describe(err) });
      return false;
    }
  }

  dismissError(): void {
    this.patch({ error: null });
  }

  /** Applies a call record from the server (socket event or response). */
  applyCall(call: Call): void {
    // An update that left the server before the call ended must not bring it back.
    if (call.status === 'live' && this.ended.has(call.callId)) return;
    if (call.status !== 'live') {
      this.ended.set(call.callId, call);
      if (this.ended.size > 50) this.ended.delete(this.ended.keys().next().value!);
    }
    const live = { ...this._state.live };
    if (call.status === 'live') live[call.conversationId] = call;
    else if (live[call.conversationId]?.callId === call.callId) delete live[call.conversationId];
    const cur = this._state.current;
    const mine = cur?.call.callId === call.callId;
    const current = cur && mine ? (call.status === 'live' ? { ...cur, call } : null) : cur;
    this.patch({ live, current, ...(mine ? this.outcomeOf(call) : {}) });
    if (this.ringOf(call.callId)) {
      const me = call.participants.find((p) => p.userId === this.selfId);
      // Answered on another device, declined, missed, or the call ended: stop ringing here.
      if (call.status !== 'live' || me?.state !== 'ringing')
        this.clearRing(call.callId, me?.state === 'missed' || me?.state === 'ringing');
    }
  }

  private outcomeOf(call: Call): Partial<CallsState> {
    const why = unansweredFor(call, this.selfId);
    if (!why) return {};
    return {
      outcome: {
        key: call.callId,
        outcome: why,
        conversationId: call.conversationId,
        media: call.media,
        ...(call.voicemailOpen ? { voicemailCallId: call.callId } : {}),
      },
    };
  }

  private ring(e: CallRingingEvent): void {
    const id = e.call.callId;
    if (this._state.current?.call.callId === id || this.ended.has(id)) return;
    // Just answered or declined here; an invitation back later rings again.
    if (this.now() - (this.handled.get(id) ?? -Infinity) < 3000) return;
    const ms = ringMs(e, this.now());
    if (ms <= 0) return;
    this.handled.delete(id);
    const timer = setTimeout(() => this.clearRing(id, true), ms);
    const at = this.rings.findIndex((r) => r.e.call.callId === id);
    if (at >= 0) {
      // The same call again (another event, or a reload of the list): one screen, new time.
      clearTimeout(this.rings[at]!.timer);
      this.rings[at] = { e, timer };
    } else this.rings.push({ e, timer });
    this.patch({
      incoming: this.rings[0]!.e,
      live: { ...this._state.live, [e.conversationId]: e.call },
    });
    // Tell the caller it rings here ("Ringing…" instead of "Calling…").
    if (at < 0 && this.api.confirmRinging)
      void sendCallAction(
        () => (this.ringOf(id) ? this.api.confirmRinging!(id) : Promise.resolve()),
        isFinalAnswer,
      );
  }

  /** Stops ringing; `missed` when it rang out unanswered (shows the missed-call notice). */
  private clearRing(callId: string, missed = false): void {
    const at = this.rings.findIndex((r) => r.e.call.callId === callId);
    if (at < 0) return;
    const [gone] = this.rings.splice(at, 1);
    clearTimeout(gone!.timer);
    const incoming = this.rings[0]?.e ?? null;
    this.patch(missed ? { incoming, missed: gone!.e } : { incoming });
  }

  dismissMissed(): void {
    if (this._state.missed) this.patch({ missed: null });
  }

  private async enter(
    pending: PendingCall,
    req: () => Promise<{ call: Call; join: CallJoin }>,
    media: CallMedia,
  ): Promise<CurrentCall | null> {
    const op = { cancelled: false };
    this.op = op;
    this.patch({ pending, error: null });
    // One call at a time: hang up the one I'm in. The UI doesn't wait for the server.
    const old = this._state.current;
    if (old) void this.leave();
    try {
      const res = await req();
      // It may have ended before this answer arrived.
      const call = this.ended.get(res.call.callId) ?? res.call;
      if (op.cancelled) {
        void this.act(call.callId, 'leave');
        return null;
      }
      if (call.status !== 'live') {
        // Busy with call waiting off, or hung up at the other end: over before it opened.
        const shown = this.outcomeOf(call);
        this.applyCall(call);
        this.patch(shown.outcome ? shown : { error: 'That call has already ended.' });
        return null;
      }
      // Voice calls are sound only: the camera starts only in a video call.
      const current: CurrentCall = {
        call,
        join: res.join,
        media: call.media === 'audio' ? 'audio' : media,
      };
      this.handled.set(call.callId, this.now());
      this.clearRing(call.callId);
      this.patch({
        current,
        live: { ...this._state.live, [call.conversationId]: call },
        error: null,
      });
      return current;
    } catch (err) {
      if (!op.cancelled) this.patch({ error: describe(err) });
      return null;
    } finally {
      if (this.op === op) {
        this.op = null;
        this.patch({ pending: null });
      }
    }
  }

  /** Hang-ups and declines: sent again until they get through (the screen doesn't wait). */
  private async act(callId: string, action: 'leave' | 'decline' | 'end'): Promise<void> {
    const call = await sendCallAction(() => this.api.callAction(callId, action), isFinalAnswer);
    if (call) this.applyCall(call);
  }

  private patch(p: Partial<CallsState>): void {
    this._state = { ...this._state, ...p };
    this.events.emit('change', this._state);
  }
}

function describe(err: unknown): string {
  if (err instanceof TransportError) {
    if (err.kind === 'network') return 'You are offline. Calls need a connection.';
    if ((err.details as { reason?: string } | undefined)?.reason === 'answered_elsewhere')
      return 'You answered this call on another device.';
    if (err.code === 'CONFLICT') return 'That call has already ended.';
    if (err.code === 'FORBIDDEN') return 'You cannot join calls in this conversation.';
    return err.message;
  }
  return err instanceof Error ? err.message : 'The call could not start.';
}
