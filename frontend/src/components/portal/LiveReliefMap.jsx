import { useEffect, useMemo, useState } from 'react';
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const KIND_STYLE = {
  request: { color: '#E99A43', label: 'Aid request', group: 'requests' },
  shelter: { color: '#26966D', label: 'Verified shelter / NGO', group: 'shelters' },
  ngo: { color: '#26966D', label: 'Verified NGO', group: 'shelters' },
  volunteer: { color: '#2563EB', label: 'Volunteer', group: 'volunteers' },
  assignment: { color: '#7C3AED', label: 'Assignment', group: 'routes' },
  pickup: { color: '#7C3AED', label: 'Pickup point', group: 'routes' },
  dropoff: { color: '#26966D', label: 'Delivery point', group: 'routes' },
  shortage: { color: '#E11D48', label: 'Resource gap', group: 'requests' },
};

const LAYER_OPTIONS = [
  { key: 'requests', label: 'Requests & gaps' },
  { key: 'shelters', label: 'Shelters & NGOs' },
  { key: 'volunteers', label: 'Volunteers' },
  { key: 'routes', label: 'Routes' },
  { key: 'density', label: 'Demand density' },
];

function FitBounds({ bounds }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 10 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 11);
    }
  }, [map, bounds]);
  return null;
}

function validCoord(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export default function LiveReliefMap({
  markers = [],
  routes = [],
  heatPoints = [],
  center = [22.5937, 78.9629],
  zoom = 5,
  height = '540px',
  onSelect,
  showControls = true,
  showLegend = true,
  emptyMessage = 'No mapped locations yet.',
}) {
  const [visible, setVisible] = useState({
    requests: true,
    shelters: true,
    volunteers: true,
    routes: true,
    density: true,
  });

  const safeMarkers = useMemo(
    () => markers.filter((marker) => validCoord(marker.latitude, marker.longitude)),
    [markers],
  );
  const safeRoutes = useMemo(
    () => routes
      .map((route) => ({
        ...route,
        positions: (route.positions || []).filter(([lat, lng]) => validCoord(lat, lng)),
      }))
      .filter((route) => route.positions.length > 1),
    [routes],
  );
  const safeHeat = useMemo(
    () => heatPoints.filter((point) => validCoord(point.latitude, point.longitude)),
    [heatPoints],
  );

  const bounds = useMemo(() => {
    const points = [
      ...safeMarkers.map((marker) => [Number(marker.latitude), Number(marker.longitude)]),
      ...safeRoutes.flatMap((route) => route.positions),
      ...safeHeat.map((point) => [Number(point.latitude), Number(point.longitude)]),
    ];
    return points;
  }, [safeMarkers, safeRoutes, safeHeat]);

  const kinds = useMemo(() => {
    const present = new Set();
    safeMarkers.forEach((marker) => present.add(marker.kind || 'request'));
    if (safeHeat.length) present.add('shortage');
    return [...present].filter((kind) => KIND_STYLE[kind]);
  }, [safeMarkers, safeHeat]);

  const activeKinds = useMemo(() => {
    const present = new Set();
    safeMarkers.forEach((marker) => {
      const style = KIND_STYLE[marker.kind || 'request'];
      if (style && visible[style.group]) present.add(marker.kind || 'request');
    });
    if (safeHeat.length && visible.density) present.add('shortage');
    return present;
  }, [safeMarkers, safeHeat, visible]);

  const legendKinds = kinds.filter((kind) => kind !== 'shortage' || safeHeat.length);
  const hasLayerOption = (key) => {
    if (key === 'routes') return safeRoutes.length > 0;
    if (key === 'density') return safeHeat.length > 0;
    return safeMarkers.some((marker) => KIND_STYLE[marker.kind || 'request']?.group === key);
  };
  const toggle = (key) => setVisible((current) => ({ ...current, [key]: !current[key] }));
  const isEmpty = safeMarkers.length === 0 && safeRoutes.length === 0 && safeHeat.length === 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
      {(showControls || showLegend) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          {showLegend ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {legendKinds.length === 0 && <span className="text-xs text-slate-400">Map legend</span>}
              {legendKinds.map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ backgroundColor: KIND_STYLE[kind].color, boxShadow: `0 0 0 1px ${KIND_STYLE[kind].color}55` }} />
                  {KIND_STYLE[kind].label}
                </span>
              ))}
            </div>
          ) : <span />}
          {showControls && (
            <div className="flex flex-wrap items-center gap-1.5">
              {LAYER_OPTIONS.filter((option) => hasLayerOption(option.key)).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => toggle(option.key)}
                  aria-pressed={visible[option.key]}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    visible[option.key]
                      ? 'border-navy/15 bg-navy text-white'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="relative" style={{ height }}>
        <MapContainer center={center} zoom={zoom} scrollWheelZoom className="h-full w-full" zoomControl>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds bounds={bounds} />

          {visible.density && safeHeat.map((point, index) => (
            <Circle
              key={`heat-${point.id || index}`}
              center={[Number(point.latitude), Number(point.longitude)]}
              radius={Number(point.weight || 1) * 14000}
              pathOptions={{
                color: '#E11D48',
                fillColor: '#FB7185',
                fillOpacity: 0.14,
                weight: 1,
                opacity: 0.3,
              }}
            >
              <Tooltip sticky>
                <strong>{point.title || 'Demand concentration'}</strong>
                {point.subtitle && <div className="text-xs text-slate-500">{point.subtitle}</div>}
              </Tooltip>
            </Circle>
          ))}

          {visible.routes && safeRoutes.map((route) => (
            <Polyline
              key={route.id}
              positions={route.positions}
              pathOptions={{ color: route.color || '#7C3AED', weight: 4, opacity: 0.8, dashArray: route.dashed ? '8 8' : undefined }}
            >
              {route.label && (
                <Tooltip sticky>
                  <strong>{route.label}</strong>
                  {route.subtitle && <div className="text-xs text-slate-500">{route.subtitle}</div>}
                </Tooltip>
              )}
            </Polyline>
          ))}

          {safeMarkers.filter((marker) => activeKinds.has(marker.kind || 'request')).map((marker, index) => {
            const style = KIND_STYLE[marker.kind || 'request'] || KIND_STYLE.request;
            const radius = Number(marker.radius || (marker.kind === 'request' ? 8 : 7));
            return (
              <CircleMarker
                key={marker.id || `${marker.kind}-${index}`}
                center={[Number(marker.latitude), Number(marker.longitude)]}
                radius={radius}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2.5,
                  fillColor: marker.color || style.color,
                  fillOpacity: 0.95,
                }}
                eventHandlers={onSelect ? { click: () => onSelect(marker, marker.kind) } : undefined}
              >
                <Tooltip direction="top" offset={[0, -6]} opacity={1}>
                  <div className="min-w-[160px] max-w-[260px]">
                    <div className="text-[13px] font-bold text-navy">{marker.title}</div>
                    {marker.subtitle && <div className="mt-0.5 text-xs text-slate-600">{marker.subtitle}</div>}
                    {marker.detail && <div className="mt-1 border-t border-slate-100 pt-1 text-[11px] text-slate-500">{marker.detail}</div>}
                    {onSelect && <div className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-accent">Click for details</div>}
                  </div>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>

        {isEmpty && (
          <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center p-4">
            <div className="rounded-xl border border-slate-200 bg-white/95 px-5 py-3 text-center text-sm font-medium text-slate-500 shadow-lg backdrop-blur">
              {emptyMessage}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
