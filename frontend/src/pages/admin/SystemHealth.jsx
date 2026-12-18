import { useQuery } from '@tanstack/react-query';
import {
  Activity, AlertTriangle, BrainCircuit, CheckCircle2, Clock3, Database, HardDrive, RefreshCw, Server, ShieldCheck, XCircle,
} from 'lucide-react';
import { api } from '../../config/api';
import { formatTime, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';

function uptimeLabel(seconds) {
  const total = Number(seconds || 0);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(' ');
}

function CheckRow({ ok, label, detail, warning = false }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-100 bg-canvas/50 p-3">
      {ok ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-verified" /> : warning ? <AlertTriangle size={17} className="mt-0.5 shrink-0 text-accent" /> : <XCircle size={17} className="mt-0.5 shrink-0 text-rose-500" />}
      <div className="min-w-0">
        <p className="text-sm font-bold text-navy">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{detail}</p>
      </div>
    </div>
  );
}

export default function SystemHealth() {
  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: async () => (await api.get('/admin/system/health')).data,
    refetchInterval: 30000,
  });
  const data = health.data;
  const apiInfo = data?.api || {};
  const ai = data?.ai || {};
  const services = data?.services || {};
  const tables = data?.tables || [];
  const buckets = data?.buckets || [];
  const aiOk = Boolean(ai.reachable);
  const aiWarning = Boolean(ai.configured) && !ai.reachable;
  const aiMode = String(ai.mode || '').toLowerCase();
  const loading = health.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System Health"
        title="Operational readiness and service checks"
        subtitle="Live diagnostics for the unified API, AI advisory agent, authentication stack, notifications, and persistence configuration. Secrets are never displayed here."
        actions={<button type="button" className="btn-primary" onClick={() => health.refetch()} disabled={health.isFetching}><RefreshCw size={14} className={health.isFetching ? 'animate-spin' : ''} /> {health.isFetching ? 'Running checks…' : 'Run health checks'}</button>}
      />

      {health.error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-bold">Health endpoint unreachable</p>
          <p className="mt-1 text-xs">{health.error.message}. Check that the API container is running and reachable from this browser.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Core API" value={apiInfo.status || (health.error ? 'DOWN' : 'CHECKING')} icon={Server} tone={apiInfo.status === 'UP' ? 'success' : 'danger'} hint={apiInfo.service ? `${apiInfo.service} · ${apiInfo.appEnv || 'env unknown'}` : 'Unified in-process backend.'} loading={loading} />
        <StatCard label="AI advisory agent" value={aiOk ? 'Reachable' : aiWarning ? 'Unreachable' : 'Not configured'} icon={BrainCircuit} tone={aiOk ? 'success' : aiWarning ? 'accent' : 'slate'} hint={ai.mode ? `AI_MODE=${ai.mode}` : 'Health probe did not report a mode.'} loading={loading} />
        <StatCard label="API uptime" value={apiInfo.uptimeSeconds != null ? uptimeLabel(apiInfo.uptimeSeconds) : '—'} icon={Clock3} tone="info" hint={apiInfo.timestamp ? `Checked ${timeAgo(apiInfo.timestamp)}` : 'Runtime since process start.'} loading={loading} />
        <StatCard label="Auth mode" value={titleCase(apiInfo.authMode || '—')} icon={ShieldCheck} tone="indigo" hint={apiInfo.authMode === 'local' ? 'Local JWT auth with demo accounts.' : apiInfo.authMode === 'aws' ? 'Amazon Cognito JWT validation.' : 'Not reported by the API.'} loading={loading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <section className="space-y-4">
          <div className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Core API</p>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-extrabold text-navy"><Server size={18} className="text-verified" /> WarmthOS unified backend</h2>
              </div>
              <StatusBadge tone={apiInfo.status === 'UP' ? 'success' : 'danger'} dot>{apiInfo.status || 'Unknown'}</StatusBadge>
            </div>
            {data && (
              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Service</dt><dd className="mt-1 font-mono text-xs font-semibold text-navy">{apiInfo.service || '—'}</dd></div>
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Environment</dt><dd className="mt-1 text-sm font-semibold text-navy">{apiInfo.appEnv || '—'}</dd></div>
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Runtime</dt><dd className="mt-1 text-sm font-semibold text-navy">{apiInfo.nodeVersion || '—'}</dd></div>
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Checked at</dt><dd className="mt-1 text-sm font-semibold text-navy">{formatTime(apiInfo.timestamp)}</dd></div>
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Uptime</dt><dd className="mt-1 text-sm font-semibold text-navy">{apiInfo.uptimeSeconds != null ? uptimeLabel(apiInfo.uptimeSeconds) : '—'}</dd></div>
                <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Auth mode</dt><dd className="mt-1 text-sm font-semibold text-navy">{titleCase(apiInfo.authMode || '—')}</dd></div>
              </dl>
            )}
          </div>

          <div className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">AI advisory agent</p>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-extrabold text-navy"><BrainCircuit size={18} className={aiOk ? 'text-verified' : aiWarning ? 'text-accent' : 'text-slate-400'} /> Priority & matching recommendations</h2>
              </div>
              <StatusBadge tone={aiOk ? 'success' : aiWarning ? 'warning' : 'slate'} dot>{aiOk ? 'Reachable' : aiWarning ? 'Unreachable' : 'Not configured'}</StatusBadge>
            </div>
            {data && (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Endpoint</p><p className="mt-1 break-all font-mono text-[11px] font-semibold text-navy">{ai.url || 'Not configured'}</p></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">AI mode</p><p className="mt-1 text-sm font-semibold text-navy">{ai.mode || 'Not reported'}</p></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Agent env</p><p className="mt-1 text-sm font-semibold text-navy">{ai.appEnv || '—'}</p></div>
                </div>
                {aiMode === 'mock' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-orange-200 bg-orange-50 p-3.5 text-xs leading-relaxed text-orange-900">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-accent" />
                    <div>
                      <p className="font-bold">Local deterministic mock mode</p>
                      <p className="mt-0.5">The AI agent is running with <code className="rounded bg-white/70 px-1 font-mono">AI_MODE=mock</code>. Priority scores and matching reasons are rule-based deterministic outputs, not live Bedrock/LLM inference. They remain advisory: every approval, assignment, or rejection requires an authorized human and is validated by the backend.</p>
                    </div>
                  </div>
                )}
                {aiMode === 'bedrock' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-800">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-bold">Amazon Bedrock mode configured</p>
                      <p className="mt-0.5">The AI agent reports Bedrock mode. Recommendations remain advisory and are never allowed to approve or dispatch relief on their own.</p>
                    </div>
                  </div>
                )}
                {ai.error && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-700">
                    <p className="font-bold">Probe error</p>
                    <p className="mt-0.5">{ai.error}</p>
                    <p className="mt-1 text-rose-600/80">Requests still work because the API handles workflow state independently. AI recommendations may be missing or fall back to deterministic scoring until the agent is reachable.</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="card">
            <p className="eyebrow">Persistence & infrastructure configuration</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-extrabold text-navy"><Database size={18} className="text-info" /> Configured tables & buckets</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Names reported by the API configuration. In local mode these are backed by LocalStack; in AWS mode by DynamoDB and S3. No credentials or keys are exposed.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-navy"><Database size={14} className="text-accent" /> DynamoDB tables ({tables.length})</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tables.map((name) => <StatusBadge key={name} tone="slate"><span className="font-mono">{name}</span></StatusBadge>)}
                  {tables.length === 0 && <span className="text-xs text-slate-400">No table names reported.</span>}
                </div>
              </div>
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-navy"><HardDrive size={14} className="text-accent" /> S3 buckets / logical buckets ({buckets.length})</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {buckets.map((name) => <StatusBadge key={name} tone="slate"><span className="font-mono">{name}</span></StatusBadge>)}
                  {buckets.length === 0 && <span className="text-xs text-slate-400">No bucket names reported.</span>}
                </div>
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Activity size={17} className="text-accent" /> Readiness checks</h2>
            <div className="mt-4 space-y-2.5">
              <CheckRow ok={apiInfo.status === 'UP'} label="Unified API responding" detail={apiInfo.status === 'UP' ? `Health endpoint answered from ${apiInfo.service || 'API'} in ${data?.api?.authMode || 'configured'} mode.` : 'The API health endpoint did not report UP.'} />
              <CheckRow ok={aiOk} warning={aiWarning} label="AI advisory agent reachable" detail={aiOk ? `Reachable at ${ai.url || 'configured endpoint'} (${ai.mode || 'mode not reported'}).` : aiWarning ? ai.error || 'The backend could not reach the AI service health endpoint. Requests continue without live advisory output.' : 'No AI service URL is configured on the API.'} />
              <CheckRow ok={Object.keys(services).length > 0} label="In-process service modules loaded" detail={Object.keys(services).length > 0 ? Object.entries(services).map(([name, value]) => `${name}: ${value}`).join(' · ') : 'No service modules reported.'} />
              <CheckRow ok={apiInfo.status === 'UP'} label="Human approval enforcement" detail="Backend workflow always re-validates approval state, stock, and volunteer availability. AI output alone cannot create assignments." />
            </div>
          </div>

          <div className="card">
            <h2 className="text-base font-extrabold text-navy">Dependency notes</h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li><strong className="text-navy">Maps:</strong> Leaflet tile requests go directly to OpenStreetMap from your browser; map pins and data come from the WarmthOS API.</li>
              <li><strong className="text-navy">AI probe:</strong> The backend performs a 2.5 second <code className="rounded bg-slate-100 px-1 font-mono">/health</code> probe against the configured AI endpoint. Unreachable AI never blocks human workflows.</li>
              <li><strong className="text-navy">Local mock data:</strong> In local Docker, DynamoDB tables and S3 buckets are emulated by LocalStack and seeded with demo accounts.</li>
            </ul>
          </div>

          <div className="card">
            <h2 className="text-base font-extrabold text-navy">Last diagnostic run</h2>
            <p className="mt-1 text-xs text-slate-500">{apiInfo.timestamp ? `${formatTime(apiInfo.timestamp)} · auto-refreshes every 30 seconds.` : 'Run health checks to capture a fresh snapshot.'}</p>
            <button type="button" className="btn-secondary mt-3 w-full" onClick={() => health.refetch()} disabled={health.isFetching}>{health.isFetching ? 'Running checks…' : 'Refresh system health'}</button>
          </div>
        </aside>
      </div>
    </div>
  );
}
