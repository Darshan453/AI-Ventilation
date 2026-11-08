import React from 'react';
import { Wind, Shield, Compass, Activity, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export default function TopHeader() {
  const factoryData = useAppStore((state) => state.factoryData);
  const activeScenario = useAppStore((state) => state.activeScenario);

  const zoneName = factoryData?.name || 'Pilot Zone Alpha';
  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const evidenceType = factoryData?.evidence_type || 'Illustrative/demo';

  return (
    <header className="header-container" style={{
      height: '56px',
      backgroundColor: '#0c1220',
      borderBottom: '1px solid #1e293b',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 1.25rem',
      userSelect: 'none',
      zIndex: 10
    }}>
      {/* Brand & Project Identity */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{
          width: '34px',
          height: '34px',
          borderRadius: '6px',
          backgroundColor: '#0284c7',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          boxShadow: '0 0 12px rgba(2, 132, 199, 0.4)'
        }}>
          <Wind size={20} />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', letterSpacing: '-0.02em', color: '#f8fafc' }}>
            Ventilation Intelligence
          </div>
          <div style={{ fontSize: '0.68rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span>{zoneName}</span>
            <span>•</span>
            <span style={{ color: '#38bdf8' }}>{dimensions.length_m}m × {dimensions.width_m}m × {dimensions.height_m}m</span>
          </div>
        </div>
      </div>

      {/* Status Badges & Evidence Standard */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {/* Origin Standard */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.2rem 0.6rem',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          backgroundColor: '#1e293b',
          color: '#94a3b8',
          border: '1px solid #334155'
        }}>
          <Compass size={13} color="#38bdf8" />
          <span>NW Origin (+X East, +Y Up, +Z South)</span>
        </div>

        {/* Evidence Badge (Must reflect source JSON strictly) */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.2rem 0.6rem',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          backgroundColor: '#451a03',
          color: '#f59e0b',
          border: '1px solid #78350f'
        }}>
          <Shield size={13} />
          <span>[{evidenceType}]</span>
        </div>

        {/* Active Scenario Badge */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.2rem 0.6rem',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          backgroundColor: '#064e3b',
          color: '#34d399',
          border: '1px solid #065f46'
        }}>
          <Activity size={13} />
          <span style={{ textTransform: 'capitalize' }}>Scenario: {activeScenario}</span>
        </div>
      </div>
    </header>
  );
}
