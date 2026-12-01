import { describe, it, expect } from 'vitest';
import {
  applyTemporalDecay,
  calculateDistanceKm,
  createClimateAlert,
  processCommunityVote,
} from './scoreService';
import type { CreateAlertInput } from '../domain/alert.types';

const BASE_COORDS = { lat: -22.0087, lng: -47.8909 }; // São Carlos - SP
const NEARBY_COORDS = { lat: -22.012, lng: -47.892 }; // ~0.38 km de distância
const FAR_COORDS = { lat: -22.05, lng: -47.92 }; // ~5.5 km de distância

const sampleInput: CreateAlertInput = {
  title: 'Alagamento na Rotatória do Cristo',
  description: 'Água cobrindo metade da faixa direita.',
  category: 'ALAGAMENTO',
  severity: 'CRITICO',
  coordinates: BASE_COORDS,
  neighborhood: 'Jardim Lutfalla',
  authorId: 'user-bela-01',
};

describe('Motor de Regras de Negócio - EcoSentinela', () => {
  it('deve calcular corretamente a distância Haversine entre dois pontos', () => {
    const dist = calculateDistanceKm(BASE_COORDS, NEARBY_COORDS);
    expect(dist).toBeGreaterThan(0.3);
    expect(dist).toBeLessThan(0.5);
  });

  it('RN01: deve criar alerta com score inicial de 50% e status EM_VERIFICACAO', () => {
    const alert = createClimateAlert(sampleInput, []);
    expect(alert.score).toBe(50);
    expect(alert.status).toBe('EM_VERIFICACAO');
  });

  it('RN01: deve promover alerta para VERIFICADO ao atingir 80% com 2 confirmações', () => {
    const t0 = new Date('2026-11-30T14:00:00Z');
    let alert = createClimateAlert(sampleInput, [], t0);

    alert = processCommunityVote(alert, 'user-2', NEARBY_COORDS, 'CONFIRM', t0);
    expect(alert.score).toBe(65);
    expect(alert.status).toBe('EM_VERIFICACAO');

    alert = processCommunityVote(alert, 'user-3', NEARBY_COORDS, 'CONFIRM', t0);
    expect(alert.score).toBe(80);
    expect(alert.status).toBe('VERIFICADO');
  });

  it('RN01: deve arquivar alerta automaticamente quando score cair abaixo de 20%', () => {
    const t0 = new Date('2026-11-30T14:00:00Z');
    let alert = createClimateAlert(sampleInput, [], t0);

    alert = processCommunityVote(alert, 'user-2', NEARBY_COORDS, 'CONTEST', t0); // 30%
    alert = processCommunityVote(alert, 'user-3', NEARBY_COORDS, 'CONTEST', t0); // 10%

    expect(alert.score).toBe(10);
    expect(alert.status).toBe('ARQUIVADO');
  });

  it('RN01: deve bloquear voto de usuário fora do raio de 2 km ou voto duplicado', () => {
    const t0 = new Date('2026-11-30T14:00:00Z');
    const alert = createClimateAlert(sampleInput, [], t0);

    expect(() =>
      processCommunityVote(alert, 'user-longe', FAR_COORDS, 'CONFIRM', t0)
    ).toThrow(/Fora do raio permitido/);

    const voted = processCommunityVote(alert, 'user-2', NEARBY_COORDS, 'CONFIRM', t0);
    expect(() =>
      processCommunityVote(voted, 'user-2', NEARBY_COORDS, 'CONFIRM', t0)
    ).toThrow(/já registrou voto/);
  });

  it('RN02: deve reduzir 10% a cada 2h sem confirmação e expirar após 12h', () => {
    const t0 = new Date('2026-11-30T10:00:00Z');
    const alert = createClimateAlert(sampleInput, [], t0); // score 50

    const plus4Hours = new Date('2026-11-30T14:00:00Z');
    const decayed = applyTemporalDecay(alert, plus4Hours);
    expect(decayed.score).toBe(30); // -20% (2 ciclos de 2h)

    const plus12Hours = new Date('2026-11-30T22:00:00Z');
    const expired = applyTemporalDecay(alert, plus12Hours);
    expect(expired.status).toBe('EXPIRADO');
    expect(expired.score).toBe(0);
  });

  it('RN03: deve bloquear criação de mais de 2 alertas em 15 minutos no raio de 500m', () => {
    const t0 = new Date('2026-11-30T14:00:00Z');
    const a1 = createClimateAlert(sampleInput, [], t0);
    const a2 = createClimateAlert(sampleInput, [a1], new Date('2026-11-30T14:05:00Z'));

    expect(() =>
      createClimateAlert(sampleInput, [a1, a2], new Date('2026-11-30T14:10:00Z'))
    ).toThrow(/RN03: Limite anti-spam atingido/);
  });
});
