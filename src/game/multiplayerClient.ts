import {
  CrewModeState,
  CrownTagState,
  KrillionOutcome,
  KrillionShrimpPickup,
  KrillionSyncState,
  KrillionTier,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerRole,
  RemoteRacerState,
  RoomSettings,
  SmokeCloudZone,
  SpikeStripHazard,
  SyncedNpcPacket,
  SyncedNpcTuple,
  TrafficDensity,
  WeatherPreset,
  unpackNpcTuple,
} from './types';

export interface RoomEventMessage {
  kind: 'bust' | 'evade' | 'crew_crash' | 'pvp_round_over' | 'crown_steal' | 'info';
  message: string;
  mode?: string;
  convertedToCop?: boolean;
  spectateMode?: boolean;
  remainingRobbers?: number;
  copId?: string;
  copName?: string;
  robberId?: string;
  robberName?: string;
  newHolderId?: string;
  newHolderName?: string;
  prevHolderName?: string;
  winner?: 'cops' | 'robbers';
}

export interface MultiplayerCallbacks {
  onConnectionChange: (connected: boolean) => void;
  onWelcome: (info: {
    clientId: string;
    slot: number;
    tagColor: string;
    roomCode: string;
    roomPhase: 'lobby' | 'racing';
    isHost: boolean;
    role: PlayerRole;
    spawnX: number;
    spawnZ: number;
    spawnSpeedKmh: number;
    settings: RoomSettings;
  }) => void;
  onRacersUpdate: (racers: RemoteRacerState[]) => void;
  onTrafficUpdate?: (traffic: SyncedNpcPacket[]) => void;
  onSettingsUpdate?: (settings: RoomSettings, hostId: string) => void;
  onSessionMeta?: (meta: {
    remainingSec: number;
    countdownRemainingSec: number;
    headstartRemainingSec: number;
    copPlayerName: string;
    globalPaused: boolean;
    globalPausedBy: string;
    heatLevel: 1 | 2 | 3 | 4 | 5;
    heatProgress: number;
    heatCooling: boolean;
    heliActive: boolean;
    heliSpotX: number;
    heliSpotZ: number;
    spikeStrips?: SpikeStripHazard[];
    smokeClouds?: SmokeCloudZone[];
    crownTag?: CrownTagState;
    krillionState?: KrillionSyncState | null;
    krillionShrimp?: KrillionShrimpPickup | null;
    crewState: CrewModeState;
  }) => void;
  onKrillionFeedback?: (info: {
    ok: boolean;
    message: string;
    tier?: KrillionTier;
    points?: number;
  }) => void;
  onKrillionOutcome?: (info: {
    roundNumber: number;
    outcome: KrillionOutcome;
    winnerName: string;
    winnerScore: number;
  }) => void;
  onRoomLaunch?: (info: {
    roomCode: string;
    hostId: string;
    settings: RoomSettings;
    countdownRemainingSec: number;
    spawnX: number;
    spawnZ: number;
    spawnSpeedKmh: number;
    traffic: SyncedNpcPacket[];
    racers: RemoteRacerState[];
  }) => void;
  onReturnedToLobby?: (info: {
    roomCode: string;
    hostId: string;
    settings: RoomSettings;
    byName: string;
  }) => void;
  onEmpHit?: (info: { byName: string; durationSec: number }) => void;
  onTeleported?: (info: { x: number; z: number; speedKmh: number }) => void;
  onPingUpdate?: (pingMs: number) => void;
  onRammed?: (info: { byName: string; pushVx: number; speedDrop: number }) => void;
  onRoomEvent?: (ev: RoomEventMessage) => void;
  onLobbyError?: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempt = 0;
  private closedManually = false;
  private callbacks: MultiplayerCallbacks;
  private customCache = new Map<string, PlayerCarCustomization>();

  public clientId = '';
  public slot = 2;
  public tagColor = '#facc15';
  public roomCode = '';
  public roomPhase: 'lobby' | 'racing' = 'lobby';
  public isHost = false;
  public playerName = 'NIGHT_RUNNER';
  public carModel: PlayerCarModel = 'jdm_sport_99';
  public customization?: PlayerCarCustomization;
  public preferredRole?: PlayerRole;
  public pendingCreateSettings?: Partial<RoomSettings>;
  public pendingMode: 'join' | 'create' = 'join';
  public pendingStrictJoin = false;
  public pendingIsSolo = false;
  public connected = false;
  public pingMs = 0;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  private mergeCachedRacers(rawRacers: RemoteRacerState[]): RemoteRacerState[] {
    const activeIds = new Set<string>();
    const out: RemoteRacerState[] = [];
    for (let i = 0; i < rawRacers.length; i++) {
      const r = rawRacers[i];
      activeIds.add(r.id);
      if (r.customization) {
        this.customCache.set(r.id, r.customization);
        out.push(r);
      } else {
        const cached = this.customCache.get(r.id);
        out.push(cached ? { ...r, customization: cached } : r);
      }
    }
    for (const id of this.customCache.keys()) {
      if (!activeIds.has(id)) {
        this.customCache.delete(id);
      }
    }
    return out;
  }

  public createLobby(
    playerName: string,
    carModel: PlayerCarModel,
    customization: PlayerCarCustomization,
    settings: Partial<RoomSettings>,
    preferredRole?: PlayerRole,
    customRoomCode?: string,
    isSolo: boolean = false
  ): void {
    this.playerName = playerName || 'NIGHT_RUNNER';
    this.carModel = carModel;
    this.customization = customization;
    this.preferredRole = preferredRole;
    this.pendingCreateSettings = settings;
    this.roomCode = customRoomCode || '';
    this.pendingMode = 'create';
    this.pendingStrictJoin = false;
    this.pendingIsSolo = isSolo;
    this.closedManually = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendCreate();
      return;
    }
    this.openSocket();
  }

  public connect(
    roomCode: string,
    playerName: string,
    carModel: PlayerCarModel,
    options?: {
      strict?: boolean;
      customization?: PlayerCarCustomization;
      preferredRole?: PlayerRole;
    }
  ): void {
    this.roomCode = roomCode || 'SHUTO-01';
    this.playerName = playerName || 'NIGHT_RUNNER';
    this.carModel = carModel;
    this.customization = options?.customization;
    this.preferredRole = options?.preferredRole;
    this.pendingMode = 'join';
    this.pendingStrictJoin = Boolean(options?.strict);
    this.closedManually = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendJoin();
      return;
    }
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedManually) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      const sendPing = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'net:ping', t: performance.now() }));
        }
      };

      ws.onopen = () => {
        this.connected = true;
        this.reconnectAttempt = 0;
        this.callbacks.onConnectionChange(true);
        sendPing();
        this.pingTimer = window.setInterval(sendPing, 2500);
        if (this.pendingMode === 'create') {
          this.sendCreate();
        } else {
          this.sendJoin();
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'net:pong') {
            const sentAt = Number(msg.t || 0);
            if (sentAt > 0) {
              const rtt = Math.max(1, Math.round(performance.now() - sentAt));
              this.pingMs = this.pingMs > 0 ? Math.round(this.pingMs * 0.65 + rtt * 0.35) : rtt;
              this.callbacks.onPingUpdate?.(this.pingMs);
            }
          } else if (msg.type === 'lobby:welcome') {
            this.clientId = String(msg.clientId || '');
            this.slot = Number(msg.slot || 1);
            this.tagColor = String(msg.tagColor || '#facc15');
            this.roomCode = String(msg.roomCode || this.roomCode);
            this.roomPhase = msg.roomPhase === 'lobby' ? 'lobby' : 'racing';
            this.isHost = Boolean(msg.isHost);
            this.pendingMode = 'join'; // subsequent reconnects rejoin this exact room
            this.pendingStrictJoin = false;
            this.customCache.clear();
            if (Array.isArray(msg.racers)) {
              const merged = this.mergeCachedRacers(msg.racers as RemoteRacerState[]);
              this.callbacks.onRacersUpdate(merged);
            }
            if (Array.isArray(msg.traffic)) {
              const rows = msg.traffic as Array<SyncedNpcTuple | SyncedNpcPacket>;
              this.callbacks.onTrafficUpdate?.(rows.map(unpackNpcTuple));
            }
            this.callbacks.onWelcome({
              clientId: this.clientId,
              slot: this.slot,
              tagColor: this.tagColor,
              roomCode: this.roomCode,
              roomPhase: this.roomPhase,
              isHost: this.isHost,
              role: (msg.role as PlayerRole) || 'racer',
              spawnX: Number(msg.spawnX || 0),
              spawnZ: Number(msg.spawnZ || 0),
              spawnSpeedKmh: Number(msg.spawnSpeedKmh || 182),
              settings: msg.settings as RoomSettings,
            });
          } else if (msg.type === 'lobby:error') {
            this.pendingMode = 'join';
            this.pendingStrictJoin = false;
            this.callbacks.onLobbyError?.(String(msg.message || 'LOBBY NOT FOUND'));
          } else if (msg.type === 'room:launch') {
            if (typeof msg.roomCode === 'string' && this.roomCode && msg.roomCode !== this.roomCode) return;
            this.roomPhase = 'racing';
            this.isHost = msg.hostId === this.clientId;
            const spawnMap = (msg.spawnPositions ?? {}) as Record<
              string,
              { x: number; z: number; speedKmh: number }
            >;
            const mine = spawnMap[this.clientId] ?? { x: 0, z: 0, speedKmh: 182 };
            const mergedRacers = Array.isArray(msg.racers)
              ? this.mergeCachedRacers(msg.racers as RemoteRacerState[])
              : [];
            const trafficList = Array.isArray(msg.traffic)
              ? (msg.traffic as Array<SyncedNpcTuple | SyncedNpcPacket>).map(unpackNpcTuple)
              : [];
            if (mergedRacers.length > 0) {
              this.callbacks.onRacersUpdate(mergedRacers);
            }
            this.callbacks.onTrafficUpdate?.(trafficList);
            this.callbacks.onRoomLaunch?.({
              roomCode: this.roomCode,
              hostId: String(msg.hostId || ''),
              settings: msg.settings as RoomSettings,
              countdownRemainingSec: Number(msg.countdownRemainingSec || 0),
              spawnX: mine.x,
              spawnZ: mine.z,
              spawnSpeedKmh: mine.speedKmh,
              traffic: trafficList,
              racers: mergedRacers,
            });
          } else if (msg.type === 'room:returned_lobby') {
            if (typeof msg.roomCode === 'string' && this.roomCode && msg.roomCode !== this.roomCode) return;
            this.roomPhase = 'lobby';
            this.isHost = msg.hostId === this.clientId;
            this.callbacks.onReturnedToLobby?.({
              roomCode: this.roomCode,
              hostId: String(msg.hostId || ''),
              settings: msg.settings as RoomSettings,
              byName: String(msg.byName || 'HOST'),
            });
          } else if (msg.type === 'player:emp_hit') {
            this.callbacks.onEmpHit?.({
              byName: String(msg.byName || 'COP'),
              durationSec: Number(msg.durationSec || 4.5),
            });
          } else if (msg.type === 'player:teleported') {
            this.callbacks.onTeleported?.({
              x: Number(msg.x || 0),
              z: Number(msg.z || 0),
              speedKmh: Number(msg.speedKmh || 195),
            });
          } else if (msg.type === 'room:settings' && msg.settings) {
            if (this.pendingMode === 'create') return;
            if (typeof msg.roomCode === 'string' && this.roomCode && msg.roomCode !== this.roomCode) return;
            this.isHost = msg.hostId === this.clientId;
            this.callbacks.onSettingsUpdate?.(msg.settings as RoomSettings, String(msg.hostId || ''));
          } else if (msg.type === 'room:event') {
            if (this.pendingMode === 'create') return;
            this.callbacks.onRoomEvent?.({
              kind: (msg.kind as RoomEventMessage['kind']) || 'info',
              message: String(msg.message || ''),
              mode: typeof msg.mode === 'string' ? msg.mode : undefined,
              convertedToCop: Boolean(msg.convertedToCop),
              spectateMode: Boolean(msg.spectateMode),
              remainingRobbers:
                typeof msg.remainingRobbers === 'number' ? msg.remainingRobbers : undefined,
              copId: typeof msg.copId === 'string' ? msg.copId : undefined,
              copName: typeof msg.copName === 'string' ? msg.copName : undefined,
              robberId: typeof msg.robberId === 'string' ? msg.robberId : undefined,
              robberName: typeof msg.robberName === 'string' ? msg.robberName : undefined,
              winner: msg.winner === 'cops' || msg.winner === 'robbers' ? msg.winner : undefined,
            });
          } else if (msg.type === 'krillion:feedback') {
            this.callbacks.onKrillionFeedback?.({
              ok: Boolean(msg.ok),
              message: String(msg.message || ''),
              tier: typeof msg.tier === 'string' ? (msg.tier as KrillionTier) : undefined,
              points: typeof msg.points === 'number' ? msg.points : undefined,
            });
          } else if (msg.type === 'krillion:outcome') {
            this.callbacks.onKrillionOutcome?.({
              roundNumber: Number(msg.roundNumber || 1),
              outcome: (msg.outcome as KrillionOutcome) || 'none',
              winnerName: String(msg.winnerName || ''),
              winnerScore: Number(msg.winnerScore || 0),
            });
          } else if (msg.type === 'player:rammed') {
            if (this.pendingMode === 'create') return;
            this.callbacks.onRammed?.({
              byName: String(msg.byName || 'RIVAL'),
              pushVx: Number(msg.pushVx || 0),
              speedDrop: Number(msg.speedDrop || 12),
            });
          } else if (msg.type === 'room:state') {
            if (this.pendingMode === 'create') return;
            if (typeof msg.roomCode === 'string' && this.roomCode && msg.roomCode !== this.roomCode) return;
            if (msg.roomPhase === 'lobby' || msg.roomPhase === 'racing') {
              this.roomPhase = msg.roomPhase;
            }
            if (typeof msg.hostId === 'string') {
              this.isHost = msg.hostId === this.clientId;
            }
            if (Array.isArray(msg.racers)) {
              const merged = this.mergeCachedRacers(msg.racers as RemoteRacerState[]);
              this.callbacks.onRacersUpdate(merged);
            }
            if (Array.isArray(msg.traffic)) {
              const rows = msg.traffic as Array<SyncedNpcTuple | SyncedNpcPacket>;
              this.callbacks.onTrafficUpdate?.(rows.map(unpackNpcTuple));
            }
            if (msg.settings) {
              this.callbacks.onSettingsUpdate?.(msg.settings as RoomSettings, String(msg.hostId || ''));
            }
            if (msg.crewState || typeof msg.sessionRemainingSec === 'number') {
              const rawHeat = Number(msg.heatLevel || 1);
              const safeHeat = (rawHeat >= 1 && rawHeat <= 5 ? Math.round(rawHeat) : 1) as 1 | 2 | 3 | 4 | 5;
              this.callbacks.onSessionMeta?.({
                remainingSec: Number(msg.sessionRemainingSec || 0),
                countdownRemainingSec: Number(msg.countdownRemainingSec || 0),
                headstartRemainingSec: Number(msg.headstartRemainingSec || 0),
                copPlayerName: String(msg.copPlayerName || ''),
                globalPaused: Boolean(msg.globalPaused),
                globalPausedBy: String(msg.globalPausedBy || ''),
                heatLevel: safeHeat,
                heatProgress: Number(msg.heatProgress ?? 0),
                heatCooling: Boolean(msg.heatCooling),
                heliActive: Boolean(msg.heliActive),
                heliSpotX: Number(msg.heliSpotX || 0),
                heliSpotZ: Number(msg.heliSpotZ || 0),
                spikeStrips: Array.isArray(msg.spikeStrips) ? (msg.spikeStrips as SpikeStripHazard[]) : undefined,
                smokeClouds: Array.isArray(msg.smokeClouds) ? (msg.smokeClouds as SmokeCloudZone[]) : undefined,
                crownTag: msg.crownTag ? (msg.crownTag as CrownTagState) : undefined,
                krillionState: (msg.krillionState as KrillionSyncState | null | undefined) ?? null,
                krillionShrimp: (msg.krillionShrimp as KrillionShrimpPickup | null | undefined) ?? null,
                crewState: (msg.crewState as CrewModeState) ?? {
                  crewScore: 0,
                  crewCombo: 1.0,
                  activeMembers: 1,
                  lastCrashBy: '',
                },
              });
            }
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.connected = false;
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.callbacks.onConnectionChange(false);
        if (!this.closedManually) {
          const delay = Math.min(5000, 1000 + this.reconnectAttempt * 1000);
          this.reconnectAttempt += 1;
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
        }
      };

      ws.onerror = () => {
        // Handled by onclose
      };
    } catch {
      this.connected = false;
      this.callbacks.onConnectionChange(false);
    }
  }

  private sendCreate(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'lobby:create',
        roomCode: this.roomCode,
        name: this.playerName,
        carModel: this.carModel,
        customization: this.customization,
        role: this.preferredRole,
        solo: this.pendingIsSolo,
        settings: this.pendingCreateSettings ?? {},
      })
    );
  }

  private sendJoin(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'lobby:join',
        roomCode: this.roomCode,
        name: this.playerName,
        carModel: this.carModel,
        customization: this.customization,
        role: this.preferredRole,
        strict: this.pendingStrictJoin,
      })
    );
  }

  public sendPlayerUpdate(payload: {
    x: number;
    z: number;
    speedKmh: number;
    yaw: number;
    isBraking: boolean;
    isBoosting: boolean;
    hazardsOn: boolean;
    highBeamsOn: boolean;
    sirenOn: boolean;
    passiveMode: boolean;
    score: number;
    combo: number;
    carModel: PlayerCarModel;
    customization?: PlayerCarCustomization;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:update', ...payload }));
  }

  public sendRoomSettings(settings: Partial<RoomSettings>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:update_settings', settings }));
  }

  public sendRoomConfig(weather: WeatherPreset, density: TrafficDensity): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:config', weather, density }));
  }

  public sendRoleChange(role: PlayerRole): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:role', role }));
  }

  public sendCrewCrash(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'crew:crash' }));
  }

  public sendRamHit(targetId: string, pushVx: number, speedDrop: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:ram', targetId, pushVx, speedDrop }));
  }

  public sendNpcImpact(payload: {
    npcId: number;
    crashVx: number;
    crashYawVel: number;
    crashSpinTimer: number;
    crashHazardTimer: number;
    speedKmh: number;
    tunnelJackknife?: boolean;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'npc:impact', ...payload }));
  }

  public sendProfileUpdate(
    name: string,
    carModel: PlayerCarModel,
    customization: PlayerCarCustomization
  ): void {
    this.playerName = name || 'NIGHT_RUNNER';
    this.carModel = carModel;
    this.customization = customization;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'player:profile',
        name: this.playerName,
        carModel,
        customization,
      })
    );
  }

  public sendLobbyState(inLobby: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:lobby_state', inLobby }));
  }

  public sendLaunchRoom(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:launch' }));
  }

  public sendAdminGlobalPause(paused: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:global_pause', paused }));
  }

  public sendAdminReturnLobby(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:return_lobby' }));
  }

  public sendKrillionAnswer(answer: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'krillion:answer', answer }));
  }

  public sendKrillionTyping(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'krillion:typing', text }));
  }

  public sendPlayerReturnLobby(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:return_lobby' }));
  }

  public sendCopAbility(ability: 'emp' | 'pit_ram'): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'cop:ability', ability }));
  }

  public sendRobberAbility(ability: 'jammer' | 'smoke'): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'robber:ability', ability }));
  }

  public sendTollSmash(heatBoost: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'toll:smash', heatBoost }));
  }

  public sendSpikeHit(stripId: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'spike:hit', stripId }));
  }

  public sendTeleportToPack(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:teleport_pack' }));
  }

  public disconnect(): void {
    this.closedManually = true;
    this.roomCode = '';
    this.connected = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
