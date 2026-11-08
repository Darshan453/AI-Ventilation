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
  Compass
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export default function RightPanel() {
  const { selectedObject, setSelectedObject, cameraMode, setCameraMode } = useAppStore();

  return (
    <aside style={{
      width: '300px',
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
          <span>Inspector & Telemetry</span>
        </div>
        <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', fontFamily: 'monospace' }}>
          Zone Alpha
        </span>
      </div>

      {/* Selected Object Section */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b', fontWeight: 700, marginBottom: '0.4rem' }}>
          Selected Target
        </div>
        {selectedObject ? (
          <div>
            <div style={{ fontWeight: 600, color: '#38bdf8' }}>{selectedObject.name}</div>
            <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Type: {selectedObject.type}</div>
            <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontFamily: 'monospace', marginTop: '0.25rem' }}>
              Pos: [{selectedObject.x}, {selectedObject.y}, {selectedObject.z}]m
            </div>
            <button
              onClick={() => setSelectedObject(null)}
              style={{
                marginTop: '0.5rem',
                fontSize: '0.65rem',
                padding: '0.2rem 0.5rem',
                background: '#1e293b',
                border: '1px solid #334155',
                color: '#cbd5e1',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Clear Selection
            </button>
          </div>
        ) : (
          <div style={{ color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.4rem', fontStyle: 'italic' }}>
            <MousePointer size={13} />
            <span>Click 3D test cube or scene objects</span>
          </div>
        )}
      </div>

      {/* Coordinate System Standards Card */}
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
          <li><strong style={{ color: '#ef4444' }}>+X</strong>: East / Length (0 → 24m)</li>
          <li><strong style={{ color: '#22c55e' }}>+Y</strong>: Up / Height (0 → 6.5m)</li>
          <li><strong style={{ color: '#3b82f6' }}>+Z</strong>: South / Width (0 → 14m)</li>
          <li><strong>Origin (0,0,0)</strong>: North-West floor corner</li>
        </ul>
      </div>

      {/* Engineering Baseline Metrics */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b', fontWeight: 700, marginBottom: '0.4rem' }}>
          Zone Envelope Specs
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.4rem' }}>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Floor Area</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>336.0 m²</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Air Volume</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>2,184 m³</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Sensible Heat</div>
            <div style={{ fontWeight: 700, color: '#f87171', fontFamily: 'monospace' }}>36.5 kW</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Rated Fans</div>
            <div style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>13,300 CFM</div>
          </div>
        </div>
      </div>

      {/* Viewport Interaction Tips */}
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
        <div>• <strong>Left Click + Drag:</strong> Orbit camera</div>
        <div>• <strong>Right Click + Drag:</strong> Pan camera</div>
        <div>• <strong>Scroll Wheel:</strong> Zoom in / out</div>
      </div>
    </aside>
  );
}

