export type AlertCategory =
  | 'ALAGAMENTO'
  | 'QUEDA_ARVORE'
  | 'ILHA_CALOR'
  | 'FALTA_ENERGIA'
  | 'PONTO_APOIO';

export type SeverityLevel = 'BAIXO' | 'MEDIO' | 'CRITICO';

export type AlertStatus =
  | 'EM_VERIFICACAO'
  | 'VERIFICADO'
  | 'ARQUIVADO'
  | 'EXPIRADO';

export type VoteType = 'CONFIRM' | 'CONTEST';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface VoteRecord {
  userId: string;
  type: VoteType;
  timestamp: string;
}

export interface ClimateAlert {
  id: string;
  title: string;
  description: string;
  category: AlertCategory;
  severity: SeverityLevel;
  status: AlertStatus;
  score: number;
  coordinates: Coordinates;
  neighborhood: string;
  authorId: string;
  createdAt: string;
  lastConfirmedAt: string;
  votes: VoteRecord[];
}

export interface CreateAlertInput {
  title: string;
  description: string;
  category: AlertCategory;
  severity: SeverityLevel;
  coordinates: Coordinates;
  neighborhood: string;
  authorId: string;
}
