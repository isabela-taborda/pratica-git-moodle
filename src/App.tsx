import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudRain,
  Compass,
  FastForward,
  Flame,
  PlusCircle,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  Trees,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  AlertCategory,
  ClimateAlert,
  SeverityLevel,
} from './domain/alert.types';
import {
  applyTemporalDecay,
  createClimateAlert,
  processCommunityVote,
} from './services/scoreService';

const STORAGE_KEY = 'ecosentinela:alerts:v1';
const USER_COORDS = { lat: -22.01, lng: -47.891 };

const INITIAL_SEED: ClimateAlert[] = [
  {
    id: 'seed-1',
    title: 'Alagamento na Av. Trabalhador São-Carlense',
    description: 'Acúmulo de água próximo ao córrego do Gregório. Evitar pista da direita.',
    category: 'ALAGAMENTO',
    severity: 'CRITICO',
    status: 'VERIFICADO',
    score: 80,
    coordinates: { lat: -22.0087, lng: -47.8909 },
    neighborhood: 'Centro',
    authorId: 'user-seed-1',
    createdAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    lastConfirmedAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
    votes: [
      { userId: 'u1', type: 'CONFIRM', timestamp: new Date().toISOString() },
      { userId: 'u2', type: 'CONFIRM', timestamp: new Date().toISOString() },
    ],
  },
  {
    id: 'seed-2',
    title: 'Queda de galho de grande porte',
    description: 'Bloqueio parcial da ciclovia e calçada após rajada de vento.',
    category: 'QUEDA_ARVORE',
    severity: 'MEDIO',
    status: 'EM_VERIFICACAO',
    score: 65,
    coordinates: { lat: -22.0115, lng: -47.893 },
    neighborhood: 'Vila Nery',
    authorId: 'user-seed-2',
    createdAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
    lastConfirmedAt: new Date(Date.now() - 1000 * 60 * 20).toISOString(),
    votes: [{ userId: 'u3', type: 'CONFIRM', timestamp: new Date().toISOString() }],
  },
];

const CATEGORY_META: Record<
  AlertCategory,
  { label: string; icon: typeof CloudRain; color: string }
> = {
  ALAGAMENTO: { label: 'Alagamento', icon: CloudRain, color: 'text-sky-400' },
  QUEDA_ARVORE: { label: 'Queda de Árvore', icon: Trees, color: 'text-emerald-400' },
  ILHA_CALOR: { label: 'Ilha de Calor', icon: Flame, color: 'text-orange-400' },
  FALTA_ENERGIA: { label: 'Queda de Energia', icon: Zap, color: 'text-amber-400' },
  PONTO_APOIO: { label: 'Ponto de Apoio', icon: ShieldAlert, color: 'text-indigo-400' },
};

export default function App() {
  const [alerts, setAlerts] = useState<ClimateAlert[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as ClimateAlert[]) : INITIAL_SEED;
  });

  const [currentUser] = useState(() => `cidadao-${Math.floor(100 + Math.random() * 900)}`);
  const [filterCategory, setFilterCategory] = useState<AlertCategory | 'TODOS'>('TODOS');
  const [isOffline, setIsOffline] = useState(false);
  const [simulatedHoursOffset, setSimulatedHoursOffset] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Estados do formulário RF02
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [category, setCategory] = useState<AlertCategory>('ALAGAMENTO');
  const [severity, setSeverity] = useState<SeverityLevel>('MEDIO');

  // RF07: Persistência Offline-First em LocalStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  }, [alerts]);

  const showMessage = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !neighborhood.trim()) return;

    try {
      const created = createClimateAlert(
        {
          title,
          description: description || 'Sem detalhes adicionais informados.',
          category,
          severity,
          coordinates: USER_COORDS,
          neighborhood,
          authorId: currentUser,
        },
        alerts
      );

      setAlerts((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
      setNeighborhood('');
      showMessage('ok', 'Ocorrência publicada com score inicial de 50% (Em Verificação).');
    } catch (error) {
      showMessage('err', error instanceof Error ? error.message : 'Erro ao registrar alerta.');
    }
  };

  const handleVote = (alertId: string, voteType: 'CONFIRM' | 'CONTEST') => {
    if (isOffline) {
      showMessage('err', 'Modo Offline ativo (RF07): votos serão sincronizados quando houver rede.');
      return;
    }

    try {
      setAlerts((prev) =>
        prev.map((item) =>
          item.id === alertId
            ? processCommunityVote(item, currentUser, USER_COORDS, voteType)
            : item
        )
      );
      showMessage(
        'ok',
        voteType === 'CONFIRM'
          ? 'Confirmação registrada (+15% de confiabilidade).'
          : 'Contestação registrada (-20% de confiabilidade).'
      );
    } catch (error) {
      showMessage('err', error instanceof Error ? error.message : 'Não foi possível votar.');
    }
  };

  const handleSimulateTimeJump = () => {
    const nextOffset = simulatedHoursOffset + 2;
    setSimulatedHoursOffset(nextOffset);
    const futureDate = new Date(Date.now() + nextOffset * 60 * 60 * 1000);

    setAlerts((prev) => prev.map((item) => applyTemporalDecay(item, futureDate)));
    showMessage(
      'ok',
      `Relógio simulado avançado em +${nextOffset}h: decaimento temporal (RN02) aplicado.`
    );
  };

  const visibleAlerts = alerts.filter(
    (a) =>
      a.status !== 'ARQUIVADO' &&
      a.status !== 'EXPIRADO' &&
      (filterCategory === 'TODOS' || a.category === filterCategory)
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">EcoSentinela</h1>
              <p className="text-xs text-slate-400">
                Micro-Alertas Climáticos & Consenso Comunitário • IFSP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleSimulateTimeJump}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition cursor-pointer"
              title="Simula passagem de tempo para testar RN02 (TTL)"
            >
              <FastForward className="w-3.5 h-3.5" />
              Simular +2h (TTL: +{simulatedHoursOffset}h)
            </button>

            <button
              type="button"
              onClick={() => setIsOffline((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                isOffline
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {isOffline ? 'Modo Offline (RF07)' : 'Online'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Esquerda: Formulário RF02 */}
        <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <PlusCircle className="w-5 h-5 text-emerald-400" />
            <h2 className="font-semibold text-base">Reportar Ocorrência (RF02)</h2>
          </div>

          <form onSubmit={handleCreateAlert} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Título do Incidente *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Enxurrada forte na Rua Episcopal"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Categoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AlertCategory)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                >
                  {Object.entries(CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Severidade</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                >
                  <option value="BAIXO">Baixo</option>
                  <option value="MEDIO">Médio</option>
                  <option value="CRITICO">Crítico</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Bairro / Referência *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Jardim Macarengo"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Descrição</label>
              <textarea
                rows={2}
                placeholder="Detalhes visuais para orientar motoristas e pedestres..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer"
            >
              Publicar Micro-Alerta
            </button>
          </form>

          <p className="mt-3 text-[11px] text-slate-500">
            Proteção RN03 ativa: máximo de 2 alertas a cada 15 min num raio de 500m por usuário ({currentUser}).
          </p>
        </section>

        {/* Coluna Direita: Feed de Validação Cruzada RF03 + RF04 */}
        <section className="lg:col-span-7 space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-xl text-sm border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Filtros RF04 */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFilterCategory('TODOS')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                filterCategory === 'TODOS'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              Todos ({alerts.filter((a) => a.status !== 'ARQUIVADO' && a.status !== 'EXPIRADO').length})
            </button>
            {Object.entries(CATEGORY_META).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterCategory(key as AlertCategory)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                  filterCategory === key
                    ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {meta.label}
              </button>
            ))}
          </div>

          {/* Lista de Ocorrências */}
          <div className="space-y-3">
            {visibleAlerts.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-400 text-sm">
                Nenhuma ocorrência ativa para o filtro selecionado.
              </div>
            ) : (
              visibleAlerts.map((alert) => {
                const meta = CATEGORY_META[alert.category];
                const Icon = meta.icon;
                const isVerified = alert.status === 'VERIFICADO';

                return (
                  <article
                    key={alert.id}
                    className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className={`p-2.5 rounded-xl bg-slate-950 border border-slate-800 ${meta.color}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-sm">{alert.title}</h3>
                            {isVerified ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3" />
                                Verificado pela Comunidade
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                <Clock className="w-3 h-3" />
                                Em Verificação
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Bairro: <strong className="text-slate-300">{alert.neighborhood}</strong> • Severidade:{' '}
                            <span
                              className={
                                alert.severity === 'CRITICO'
                                  ? 'text-rose-400 font-semibold'
                                  : alert.severity === 'MEDIO'
                                    ? 'text-amber-300'
                                    : 'text-sky-300'
                              }
                            >
                              {alert.severity}
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="text-sm text-slate-300">{alert.description}</p>

                    {/* Barra de Score RN01 */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                          Score de Confiabilidade (RN01)
                        </span>
                        <span className="font-bold text-slate-200">{alert.score}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            alert.score >= 80
                              ? 'bg-emerald-400'
                              : alert.score >= 40
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${alert.score}%` }}
                        />
                      </div>
                    </div>

                    {/* Ações RF03 */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80">
                      <span className="text-[11px] text-slate-500">
                        {alert.votes.length} validação(ões) comunitária(s)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVote(alert.id, 'CONFIRM')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition cursor-pointer"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          Ainda acontece (+15%)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVote(alert.id, 'CONTEST')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 transition cursor-pointer"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                          Já normalizou (-20%)
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
