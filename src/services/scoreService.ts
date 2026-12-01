import type {
  ClimateAlert,
  Coordinates,
  CreateAlertInput,
  VoteType,
} from '../domain/alert.types';

export const SCORE_CONFIG = {
  INITIAL_SCORE: 50,
  CONFIRM_DELTA: 15,
  CONTEST_DELTA: -20,
  VERIFIED_THRESHOLD: 80,
  ARCHIVE_THRESHOLD: 20,
  MAX_VALIDATION_RADIUS_KM: 2.0,
  DECAY_INTERVAL_HOURS: 2,
  DECAY_DELTA: -10,
  MAX_TTL_HOURS: 12,
  SPAM_WINDOW_MINUTES: 15,
  SPAM_RADIUS_KM: 0.5,
  SPAM_MAX_ALERTS: 2,
} as const;

/**
 * Calcula a distância em quilômetros entre duas coordenadas geográficas
 * utilizando a fórmula de Haversine.
 */
export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const EARTH_RADIUS_KM = 6371;

  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * RN03 — Prevenção de Spam:
 * Bloqueia se o mesmo usuário tentar registrar mais de 2 alertas
 * em um intervalo de 15 minutos dentro de um raio de 500 metros.
 */
export function validateAntiSpam(
  input: CreateAlertInput,
  existingAlerts: readonly ClimateAlert[],
  now: Date = new Date()
): void {
  const windowMs = SCORE_CONFIG.SPAM_WINDOW_MINUTES * 60 * 1000;

  const recentNearbyAlerts = existingAlerts.filter((alert) => {
    if (alert.authorId !== input.authorId) return false;

    const elapsedMs = now.getTime() - new Date(alert.createdAt).getTime();
    if (elapsedMs < 0 || elapsedMs > windowMs) return false;

    const distanceKm = calculateDistanceKm(alert.coordinates, input.coordinates);
    return distanceKm <= SCORE_CONFIG.SPAM_RADIUS_KM;
  });

  if (recentNearbyAlerts.length >= SCORE_CONFIG.SPAM_MAX_ALERTS) {
    throw new Error(
      'RN03: Limite anti-spam atingido (máx. 2 alertas a cada 15 min em um raio de 500m).'
    );
  }
}

/**
 * RF02 + RN01 — Cria uma nova ocorrência com score inicial de 50%.
 */
export function createClimateAlert(
  input: CreateAlertInput,
  existingAlerts: readonly ClimateAlert[],
  now: Date = new Date()
): ClimateAlert {
  validateAntiSpam(input, existingAlerts, now);

  const isoNow = now.toISOString();
  return {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category,
    severity: input.severity,
    status: 'EM_VERIFICACAO',
    score: SCORE_CONFIG.INITIAL_SCORE,
    coordinates: input.coordinates,
    neighborhood: input.neighborhood.trim(),
    authorId: input.authorId,
    createdAt: isoNow,
    lastConfirmedAt: isoNow,
    votes: [],
  };
}

/**
 * RF03 + RN01 — Motor de Consenso Comunitário:
 * - Valida raio máximo de 2 km
 * - Impede voto duplicado do mesmo usuário
 * - Confirmação soma +15%; Contestação subtrai -20%
 * - >= 80% -> VERIFICADO | < 20% -> ARQUIVADO
 */
export function processCommunityVote(
  alert: ClimateAlert,
  userId: string,
  userCoords: Coordinates,
  voteType: VoteType,
  now: Date = new Date()
): ClimateAlert {
  if (alert.status === 'ARQUIVADO' || alert.status === 'EXPIRADO') {
    throw new Error('Não é possível votar em um alerta encerrado.');
  }

  const alreadyVoted = alert.votes.some((v) => v.userId === userId);
  if (alreadyVoted) {
    throw new Error('Usuário já registrou voto nesta ocorrência.');
  }

  const distanceKm = calculateDistanceKm(alert.coordinates, userCoords);
  if (distanceKm > SCORE_CONFIG.MAX_VALIDATION_RADIUS_KM) {
    throw new Error(
      `RN01: Fora do raio permitido de ${SCORE_CONFIG.MAX_VALIDATION_RADIUS_KM} km (distância atual: ${distanceKm.toFixed(2)} km).`
    );
  }

  const delta =
    voteType === 'CONFIRM'
      ? SCORE_CONFIG.CONFIRM_DELTA
      : SCORE_CONFIG.CONTEST_DELTA;

  const updatedScore = Math.max(0, Math.min(100, alert.score + delta));

  let updatedStatus = alert.status;
  if (updatedScore >= SCORE_CONFIG.VERIFIED_THRESHOLD) {
    updatedStatus = 'VERIFICADO';
  } else if (updatedScore < SCORE_CONFIG.ARCHIVE_THRESHOLD) {
    updatedStatus = 'ARQUIVADO';
  } else {
    updatedStatus = 'EM_VERIFICACAO';
  }

  const isoNow = now.toISOString();

  return {
    ...alert,
    score: updatedScore,
    status: updatedStatus,
    lastConfirmedAt: voteType === 'CONFIRM' ? isoNow : alert.lastConfirmedAt,
    votes: [...alert.votes, { userId, type: voteType, timestamp: isoNow }],
  };
}

/**
 * RN02 — Decaimento Temporal (TTL):
 * - Expira automaticamente após 12 horas da criação
 * - Perde 10% a cada 2 horas sem novas confirmações
 */
export function applyTemporalDecay(
  alert: ClimateAlert,
  now: Date = new Date()
): ClimateAlert {
  if (alert.status === 'ARQUIVADO' || alert.status === 'EXPIRADO') {
    return alert;
  }

  const ageHours =
    (now.getTime() - new Date(alert.createdAt).getTime()) / (1000 * 60 * 60);

  if (ageHours >= SCORE_CONFIG.MAX_TTL_HOURS) {
    return {
      ...alert,
      score: 0,
      status: 'EXPIRADO',
    };
  }

  const hoursSinceConfirmation =
    (now.getTime() - new Date(alert.lastConfirmedAt).getTime()) /
    (1000 * 60 * 60);

  const decayCycles = Math.floor(
    hoursSinceConfirmation / SCORE_CONFIG.DECAY_INTERVAL_HOURS
  );

  if (decayCycles <= 0) {
    return alert;
  }

  const decayedScore = Math.max(
    0,
    alert.score + decayCycles * SCORE_CONFIG.DECAY_DELTA
  );

  const updatedStatus =
    decayedScore < SCORE_CONFIG.ARCHIVE_THRESHOLD
      ? 'ARQUIVADO'
      : decayedScore >= SCORE_CONFIG.VERIFIED_THRESHOLD
        ? 'VERIFICADO'
        : 'EM_VERIFICACAO';

  return {
    ...alert,
    score: decayedScore,
    status: updatedStatus,
  };
}
