import React from 'react';
import { 
  Info, 
  Layers, 
  Maximize2, 
  Zap, 
  Wind, 
  Thermometer, 
  MousePointer, 
  Move3d,
  Compass,
  CheckCircle2,
  XCircle,
  Cpu,
  Activity,
  Box,
  Users
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export default function RightPanel() {
  const factoryData = useAppStore((state) => state.factoryData);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5, volume_m3: 2184 };
  const equipment = factoryData?.equipment || [];
  const fans = factoryData?.fans || [];
  const sensors = factoryData?.sensors || [];
  const openings = factoryData?.openings || [];
  const workstations = factoryData?.worker_stations || [];

  // Derive total thermal loads and airflows dynamically from JSON
  const totalHeatKw = equipment.reduce((acc, eq) => acc + (eq.sensible_heat_emission_kw || 0), 0);
  const totalFanCfm = fans.reduce((acc, f) => acc + (f.rated_airflow_cfm || 0), 0);
  const totalFanM3s = fans.reduce((acc, f) => acc + (f.rated_airflow_m3s || 0), 0);
  const floorAreaM2 = dimensions.length_m * dimensions.width_m;

  return (
    <aside style={{
      width: '320px',
      backgroundColor: '#0c1220',
      borderLeft: '1px solid #1e293b',
      display: 'flex',
      flexDirection: 'column',
      padding: '1rem',
      gap: '1rem',
      overflowY: 'auto',
      fontSize: '0.75rem',
      userSelect: 'none'
    }}>
      {/* Panel Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #1e293b', paddingBottom: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, color: '#f8fafc', fontSize: '0.82rem' }}>
          <Info size={15} color="#38bdf8" />
          <span>Engineering Telemetry</span>
        </div>
        <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', fontFamily: 'monospace' }}>
          {factoryData?.zone_id || 'zone_pilot'}
        </span>
      </div>

      {/* SECTION 1: Selected Object Inspector */}
      {selectedObject ? (
        <div style={{
          backgroundColor: '#131b2e',
          border: '1px solid #0284c7',
          borderRadius: '8px',
          padding: '0.85rem',
          boxShadow: '0 4px 12px rgba(2, 132, 199, 0.15)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.4rem' }}>
            <span style={{
              fontSize: '0.62rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#38bdf8',
              backgroundColor: '#0284c725',
              padding: '0.15rem 0.45rem',
              borderRadius: '4px'
            }}>
              {selectedObject.objectCategory || 'Selected Object'}
            </span>
            <button
              onClick={() => setSelectedObject(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                fontSize: '0.7rem',
                padding: 0
              }}
              title="Deselect"
            >
              ✕
            </button>
          </div>

          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#f8fafc', marginTop: '0.2rem' }}>
            {selectedObject.name || selectedObject.id}
          </div>
          <div style={{ fontSize: '0.68rem', color: '#64748b', fontFamily: 'monospace', marginBottom: '0.6rem' }}>
            ID: {selectedObject.id}
          </div>

          {/* Location & Coordinates */}
          <div style={{
            backgroundColor: '#0f172a',
            borderRadius: '6px',
            padding: '0.5rem',
            marginBottom: '0.6rem',
            border: '1px solid #1e293b'
          }}>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8', textTransform: 'uppercase' }}>Anchor Position</div>
            <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontFamily: 'monospace', fontWeight: 600 }}>
              {selectedObject.coordinates || `(${selectedObject.x_m}m, ${selectedObject.y_m}m, ${selectedObject.z_m}m)`}
            </div>
          </div>

          {/* Dynamic Engineering Specs */}
          {selectedObject.specs && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {Object.entries(selectedObject.specs).map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '0.3rem 0.4rem',
                    backgroundColor: '#0f172a80',
                    borderRadius: '4px',
                    border: '1px solid #1e293b50',
                    fontSize: '0.68rem'
                  }}
                >
                  <span style={{ color: '#94a3b8' }}>{label}</span>
                  <span style={{ fontWeight: 600, color: '#f1f5f9', fontFamily: 'monospace' }}>{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{
          backgroundColor: '#131b2e',
          border: '1px dashed #334155',
          borderRadius: '8px',
          padding: '0.75rem',
          textAlign: 'center',
          color: '#64748b'
        }}>
          <MousePointer size={18} style={{ margin: '0 auto 0.4rem auto', color: '#38bdf8' }} />
          <div style={{ fontWeight: 600, color: '#cbd5e1' }}>Interactive Inspector</div>
          <div style={{ fontSize: '0.65rem', marginTop: '0.2rem' }}>
            Click on any machine, fan, sensor, opening, or workstation in the 3D twin to view real engineering properties.
          </div>
        </div>
      )}

      {/* SECTION 2: Derived Factory Zone Specifications */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b', fontWeight: 700, marginBottom: '0.5rem' }}>
          Loaded Zone Metrics (JSON Source)
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Floor Area</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>{floorAreaM2.toFixed(1)} m²</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Air Volume</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>{dimensions.volume_m3.toLocaleString()} m³</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Sensible Heat</div>
            <div style={{ fontWeight: 700, color: '#f87171', fontFamily: 'monospace' }}>{totalHeatKw.toFixed(1)} kW</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Total Rated Fans</div>
            <div style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>{totalFanCfm.toLocaleString()} CFM</div>
          </div>
        </div>

        {/* Entity Counts */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.6rem', padding: '0.4rem', backgroundColor: '#0f172a', borderRadius: '4px', fontSize: '0.65rem' }}>
          <span>Machinery: <strong style={{ color: '#f8fafc' }}>{equipment.length}</strong></span>
          <span>Fans: <strong style={{ color: '#38bdf8' }}>{fans.length}</strong></span>
          <span>Sensors: <strong style={{ color: '#10b981' }}>{sensors.length}</strong></span>
          <span>Openings: <strong style={{ color: '#cbd5e1' }}>{openings.length}</strong></span>
        </div>
      </div>

      {/* SECTION 3: Coordinate Standard Reference */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#38bdf8', fontWeight: 600, marginBottom: '0.4rem' }}>
          <Compass size={14} />
          <span>Coordinate Convention</span>
        </div>
        <div style={{ fontSize: '0.68rem', color: '#94a3b8', lineHeight: '1.4' }}>
          Right-Handed Cartesian System:
        </div>
        <ul style={{ margin: '0.4rem 0 0 1.1rem', padding: 0, color: '#cbd5e1', fontSize: '0.68rem', lineHeight: '1.5' }}>
          <li><strong style={{ color: '#ef4444' }}>+X</strong>: East / Length (0 → {dimensions.length_m}m)</li>
          <li><strong style={{ color: '#22c55e' }}>+Y</strong>: Up / Height (0 → {dimensions.height_m}m)</li>
          <li><strong style={{ color: '#3b82f6' }}>+Z</strong>: South / Width (0 → {dimensions.width_m}m)</li>
          <li><strong>Origin (0,0,0)</strong>: North-West floor corner</li>
        </ul>
      </div>

      {/* SECTION 4: Navigation Instructions */}
      <div style={{
        marginTop: 'auto',
        backgroundColor: '#0a101d',
        border: '1px dashed #1e293b',
        borderRadius: '6px',
        padding: '0.6rem',
        fontSize: '0.65rem',
        color: '#64748b',
        lineHeight: '1.4'
      }}>
        <div style={{ fontWeight: 600, color: '#94a3b8', marginBottom: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <Move3d size={12} /> Navigation Controls
        </div>
        <div>• <strong>Left Click + Drag:</strong> Orbit camera around zone</div>
        <div>• <strong>Right Click + Drag:</strong> Pan camera</div>
        <div>• <strong>Scroll Wheel:</strong> Zoom in / out</div>
        <div>• <strong>Click empty space:</strong> Clear selection</div>
      </div>
    </aside>
  );
}
