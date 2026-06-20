import { useState } from 'react';
import {
  Wrench,
  Plus,
  X,
  AlertTriangle,
  Clock,
  MapPin,
  Trash2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  TramFront,
  GitBranch,
  CalendarClock,
} from 'lucide-react';
import { stations, metroLines, getStationById, getLineById } from '@/data/metroNetwork';
import {
  useMetroStore,
  getSeverityLabel,
  getSeverityColor,
  getCategoryLabel,
  getStatusLabel,
  getScopeLabel,
  evaluateWorkOrderImpact,
} from '@/store/metroStore';
import type {
  WorkOrderSeverity,
  WorkOrderScope,
  WorkOrderStatus,
  WorkOrderCategory,
} from '@/types/metro';
import { cn } from '@/lib/utils';

const severities: { value: WorkOrderSeverity; label: string; color: string; desc: string }[] = [
  { value: 'low', label: '轻微', color: 'bg-green-500', desc: '影响通行速度10%' },
  { value: 'medium', label: '一般', color: 'bg-yellow-500', desc: '影响通行速度30%' },
  { value: 'high', label: '严重', color: 'bg-orange-500', desc: '可能导致站点封锁' },
  { value: 'critical', label: '紧急', color: 'bg-red-500', desc: '必定导致区域封锁' },
];

const categories: { value: WorkOrderCategory; label: string }[] = [
  { value: 'maintenance', label: '日常维护' },
  { value: 'repair', label: '故障维修' },
  { value: 'inspection', label: '安全巡检' },
  { value: 'upgrade', label: '升级改造' },
];

const statuses: { value: WorkOrderStatus; label: string }[] = [
  { value: 'active', label: '进行中' },
  { value: 'scheduled', label: '已排期' },
  { value: 'completed', label: '已完成' },
];

const scopes: { value: WorkOrderScope; label: string }[] = [
  { value: 'station', label: '单个站点' },
  { value: 'line', label: '整条线路' },
  { value: 'segment', label: '区间段' },
];

function nowLocalISO(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function WorkOrderPanel() {
  const {
    workOrders,
    addWorkOrder,
    updateWorkOrder,
    removeWorkOrder,
    getActiveWorkOrders,
  } = useMetroStore();

  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<WorkOrderCategory>('maintenance');
  const [severity, setSeverity] = useState<WorkOrderSeverity>('medium');
  const [scope, setScope] = useState<WorkOrderScope>('station');
  const [stationId, setStationId] = useState('');
  const [lineId, setLineId] = useState('');
  const [fromStationId, setFromStationId] = useState('');
  const [toStationId, setToStationId] = useState('');
  const [startTime, setStartTime] = useState(nowLocalISO());
  const [endTime, setEndTime] = useState(nowLocalISO(120));
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<WorkOrderStatus>('active');
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setTitle('');
    setCategory('maintenance');
    setSeverity('medium');
    setScope('station');
    setStationId('');
    setLineId('');
    setFromStationId('');
    setToStationId('');
    setStartTime(nowLocalISO());
    setEndTime(nowLocalISO(120));
    setDescription('');
    setStatus('active');
    setFormError('');
  };

  const lineStations = lineId ? getLineById(lineId)?.stations ?? [] : [];

  const handleSubmit = () => {
    setFormError('');
    if (!title.trim()) {
      setFormError('请输入工单标题');
      return;
    }
    if (scope === 'station' && !stationId) {
      setFormError('请选择站点');
      return;
    }
    if (scope === 'line' && !lineId) {
      setFormError('请选择线路');
      return;
    }
    if (scope === 'segment' && (!lineId || !fromStationId || !toStationId)) {
      setFormError('请选择线路和起止站点');
      return;
    }
    if (fromStationId && toStationId && fromStationId === toStationId) {
      setFormError('起止站点不能相同');
      return;
    }
    if (new Date(startTime) >= new Date(endTime)) {
      setFormError('结束时间必须晚于开始时间');
      return;
    }

    addWorkOrder({
      title: title.trim(),
      category,
      severity,
      scope,
      stationId: scope === 'station' ? stationId : undefined,
      lineId: scope === 'line' || scope === 'segment' ? lineId : undefined,
      fromStationId: scope === 'segment' ? fromStationId : undefined,
      toStationId: scope === 'segment' ? toStationId : undefined,
      startTime,
      endTime,
      description: description.trim(),
      status,
    });

    resetForm();
    setShowForm(false);
  };

  const activeCount = getActiveWorkOrders().length;
  const impact = evaluateWorkOrderImpact(workOrders);

  const sortedWorkOrders = [...workOrders].sort((a, b) => {
    const order: Record<WorkOrderStatus, number> = { active: 0, scheduled: 1, completed: 2 };
    return order[a.status] - order[b.status];
  });

  const renderTargetText = (wo: typeof workOrders[number]) => {
    if (wo.scope === 'station' && wo.stationId) {
      const s = getStationById(wo.stationId);
      return s?.name ?? '未知站点';
    }
    if (wo.scope === 'line' && wo.lineId) {
      const l = getLineById(wo.lineId);
      return l?.name ?? '未知线路';
    }
    if (wo.scope === 'segment' && wo.lineId && wo.fromStationId && wo.toStationId) {
      const l = getLineById(wo.lineId);
      const f = getStationById(wo.fromStationId);
      const t = getStationById(wo.toStationId);
      return `${l?.name.split('（')[0]}: ${f?.name} → ${t?.name}`;
    }
    return '-';
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Wrench size={18} className="text-orange-500" />
            运营维修工单
            {activeCount > 0 && (
              <span className="ml-1 px-2 py-0.5 bg-orange-100 text-orange-700 text-xs font-bold rounded-full">
                {activeCount} 生效中
              </span>
            )}
          </h3>
          <button
            onClick={() => {
              resetForm();
              setShowForm(!showForm);
            }}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1',
              showForm
                ? 'bg-slate-200 text-slate-700'
                : 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md hover:from-orange-600 hover:to-amber-600',
            )}
          >
            {showForm ? (
              <>
                <X size={14} />
                取消
              </>
            ) : (
              <>
                <Plus size={14} />
                新建工单
              </>
            )}
          </button>
        </div>

        {(impact.blockedStations.length > 0 || Object.keys(impact.timeMultiplier).length > 0) && (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 mb-1">
              <AlertTriangle size={13} />
              工单影响评估
            </div>
            <div className="text-xs text-amber-700 space-y-0.5">
              {impact.blockedStations.length > 0 && (
                <div>封锁站点: {impact.blockedStations.map((id) => getStationById(id)?.name).join('、')}</div>
              )}
              {Object.keys(impact.timeMultiplier).length > 0 && (
                <div>受影响节点: {Object.keys(impact.timeMultiplier).length} 处</div>
              )}
              {impact.fareMultiplier > 1 && (
                <div>票价系数: ×{impact.fareMultiplier.toFixed(2)}</div>
              )}
            </div>
          </div>
        )}

        {showForm && (
          <div className="mb-3 p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">工单标题</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：1号线信号系统检修"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">类别</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkOrderCategory)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  {categories.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">状态</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as WorkOrderStatus)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  {statuses.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">严重程度</label>
              <div className="grid grid-cols-4 gap-2">
                {severities.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setSeverity(s.value)}
                    className={cn(
                      'flex flex-col items-center gap-1 px-2 py-2 rounded-lg border text-xs transition-all',
                      severity === s.value
                        ? 'border-orange-400 bg-orange-50 shadow-sm'
                        : 'border-slate-200 bg-white hover:bg-slate-50',
                    )}
                  >
                    <span className={cn('w-3 h-3 rounded-full', s.color)} />
                    <span className="font-medium text-slate-700">{s.label}</span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {severities.find((s) => s.value === severity)?.desc}
              </p>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">影响范围</label>
              <div className="grid grid-cols-3 gap-2">
                {scopes.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setScope(s.value)}
                    className={cn(
                      'flex items-center justify-center gap-1 px-2 py-2 rounded-lg border text-xs font-medium transition-all',
                      scope === s.value
                        ? 'border-orange-400 bg-orange-50 text-orange-700 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {s.value === 'station' && <MapPin size={12} />}
                    {s.value === 'line' && <TramFront size={12} />}
                    {s.value === 'segment' && <GitBranch size={12} />}
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {scope === 'station' && (
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">站点</label>
                <select
                  value={stationId}
                  onChange={(e) => setStationId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  <option value="">-- 选择站点 --</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}

            {(scope === 'line' || scope === 'segment') && (
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">线路</label>
                <select
                  value={lineId}
                  onChange={(e) => {
                    setLineId(e.target.value);
                    setFromStationId('');
                    setToStationId('');
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  <option value="">-- 选择线路 --</option>
                  {metroLines.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
            )}

            {scope === 'segment' && lineId && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-500 mb-1 block">起始站点</label>
                  <select
                    value={fromStationId}
                    onChange={(e) => setFromStationId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    <option value="">-- 选择 --</option>
                    {lineStations.map((sid) => {
                      const s = getStationById(sid);
                      return <option key={sid} value={sid}>{s?.name}</option>;
                    })}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-500 mb-1 block">结束站点</label>
                  <select
                    value={toStationId}
                    onChange={(e) => setToStationId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    <option value="">-- 选择 --</option>
                    {lineStations.map((sid) => {
                      const s = getStationById(sid);
                      return <option key={sid} value={sid}>{s?.name}</option>;
                    })}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block flex items-center gap-1">
                  <CalendarClock size={12} />
                  开始时间
                </label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block flex items-center gap-1">
                  <CalendarClock size={12} />
                  结束时间
                </label>
                <input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">备注说明</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="可选：描述维修内容等"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
              />
            </div>

            {formError && (
              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg">
                {formError}
              </div>
            )}

            <button
              onClick={handleSubmit}
              className="w-full py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 text-white font-semibold rounded-lg shadow-md hover:from-orange-600 hover:to-amber-600 transition-all"
            >
              创建工单
            </button>
          </div>
        )}

        {sortedWorkOrders.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400">
            暂无工单，点击"新建工单"添加运营维修任务
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {sortedWorkOrders.map((wo) => {
              const expanded = expandedId === wo.id;
              const isActive = getActiveWorkOrders().some((w) => w.id === wo.id);
              return (
                <div
                  key={wo.id}
                  className={cn(
                    'rounded-xl border overflow-hidden transition-all',
                    isActive ? 'border-orange-200 bg-orange-50/40' : 'border-slate-200 bg-white',
                  )}
                >
                  <div
                    className="flex items-center gap-2 p-3 cursor-pointer hover:bg-slate-50"
                    onClick={() => setExpandedId(expanded ? null : wo.id)}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: getSeverityColor(wo.severity) }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">{wo.title}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span>{getScopeLabel(wo.scope)}</span>
                        <span>·</span>
                        <span className="truncate">{renderTargetText(wo)}</span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-bold shrink-0',
                        wo.status === 'active' && 'bg-orange-100 text-orange-700',
                        wo.status === 'scheduled' && 'bg-blue-100 text-blue-700',
                        wo.status === 'completed' && 'bg-green-100 text-green-700',
                      )}
                    >
                      {getStatusLabel(wo.status)}
                    </span>
                    {expanded ? <ChevronUp size={14} className="text-slate-400 shrink-0" /> : <ChevronDown size={14} className="text-slate-400 shrink-0" />}
                  </div>

                  {expanded && (
                    <div className="px-3 pb-3 pt-0 space-y-2 border-t border-slate-100">
                      <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                        <div className="text-slate-500">类别：<span className="text-slate-700">{getCategoryLabel(wo.category)}</span></div>
                        <div className="text-slate-500">严重度：<span className="font-semibold" style={{ color: getSeverityColor(wo.severity) }}>{getSeverityLabel(wo.severity)}</span></div>
                        <div className="text-slate-500 col-span-2 flex items-center gap-1">
                          <Clock size={11} />
                          {new Date(wo.startTime).toLocaleString()} → {new Date(wo.endTime).toLocaleString()}
                        </div>
                      </div>
                      {wo.description && (
                        <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg">
                          {wo.description}
                        </div>
                      )}
                      <div className="flex gap-2 pt-1">
                        <select
                          value={wo.status}
                          onChange={(e) => updateWorkOrder(wo.id, { status: e.target.value as WorkOrderStatus })}
                          onClick={(e) => e.stopPropagation()}
                          className="flex-1 px-2 py-1.5 bg-white border border-slate-200 rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-orange-400"
                        >
                          {statuses.map((s) => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                          ))}
                        </select>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeWorkOrder(wo.id);
                            setExpandedId(null);
                          }}
                          className="px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-600 rounded-md text-xs hover:bg-rose-100 transition-colors flex items-center gap-1"
                        >
                          <Trash2 size={12} />
                          删除
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
