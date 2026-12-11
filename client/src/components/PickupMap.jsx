import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

// Shows pickup points on an OpenStreetMap map.
// Privacy: the map (and so any request to OpenStreetMap's tile servers, which receive the visitor's IP address)
// loads ONLY after the person presses the button. Nothing about the user's own location is requested or drawn.
// Names are placed with textContent, never as HTML, so a pickup point name can never inject markup.
export default function PickupMap({ points, selectedId, onSelect, height = 320 }) {
  const mapped = points.filter((p) => p.mapped);
  const [enabled, setEnabled] = useState(false);
  const [failed, setFailed] = useState(false);
  const node = useRef(null);

  useEffect(() => {
    if (!enabled || !node.current || mapped.length === 0) return undefined;
    let map; let cancelled = false;
    (async () => {
      try {
        const L = (await import('leaflet')).default;
        await import('leaflet/dist/leaflet.css');
        if (cancelled || !node.current) return;
        map = L.map(node.current, { scrollWheelZoom: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        const bounds = [];
        mapped.forEach((p) => {
          const active = String(p.id) === String(selectedId);
          const marker = L.circleMarker([p.latitude, p.longitude], { radius: active ? 12 : 9, color: '#0F4C4F', weight: 3, fillColor: active ? '#0F4C4F' : '#C58A3F', fillOpacity: 1 }).addTo(map);
          const label = document.createElement('span');
          label.textContent = p.name;
          marker.bindTooltip(label);
          if (onSelect) marker.on('click', () => onSelect(p.id));
          bounds.push([p.latitude, p.longitude]);
        });
        if (bounds.length === 1) map.setView(bounds[0], 17); else map.fitBounds(bounds, { padding: [30, 30] });
      } catch { setFailed(true); }
    })();
    return () => { cancelled = true; if (map) map.remove(); };
  }, [enabled, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (mapped.length === 0) {
    return <p className="muted">{points.length ? 'These pickup points have not been placed on the map yet. Use the list.' : 'No pickup points have been set up yet.'}</p>;
  }
  if (!enabled) {
    return (
      <div className="map-gate">
        <button type="button" className="btn btn--secondary" onClick={() => setEnabled(true)}><MapPin size={16} aria-hidden="true" />Show map</button>
        <p className="muted">Showing the map loads tiles from OpenStreetMap, which can see your IP address. BorrowBox never asks for your location.</p>
      </div>
    );
  }
  return failed
    ? <p className="muted">The map could not be loaded. The list of pickup points still works.</p>
    : <div ref={node} className="map" style={{ height }} role="img" aria-label={`Map showing ${mapped.length} campus pickup ${mapped.length === 1 ? 'point' : 'points'}. The same points are listed in text nearby.`} />;
}
