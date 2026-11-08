import React from 'react';
import { Wind, Shield, Compass, Activity, CheckCircle2, GitCompare, RotateCcw, Eye } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export default function TopHeader() {
  const factoryData = useAppStore((state) => state.factoryData);
  const activeScenario = useAppStore((state) => state.activeScenario);
  const setIsDiffModalOpen = useAppStore((state) => state.setIsDiffModalOpen);
  const showGhostBaseline = useAppStore((state) => state.showGhostBaseline);
  const setShowGhostBaseline = useAppStore((state) => state.setShowGhostBaseline);
  const resetAllToBaseline = useAppStore((state) => state.resetAllToBaseline);

  const zoneName = factoryData?.name || 'Pilot Zone Alpha';
  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const evidenceType = factoryData?.evidence_type || 'Illustrative/demo';
  const isCustomScenario = activeScenario !== 'baseline';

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

      {/* Scenario Controls & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        {/* Ghost Baseline Toggle (when scenario modified) */}
        {isCustomScenario && (
          <button
            onClick={() => setShowGhostBaseline(!showGhostBaseline)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.25rem 0.55rem',
              borderRadius: '4px',
              fontSize: '0.7rem',
              fontWeight: 600,
              backgroundColor: showGhostBaseline ? '#0c2738' : '#1e293b',
              color: showGhostBaseline ? '#38bdf8' : '#64748b',
              border: `1px solid ${showGhostBaseline ? '#0284c7' : '#334155'}`,
              cursor: 'pointer'
            }}
            title="Toggle ghost wireframes of original baseline fans"
          >
            <Eye size={13} />
            <span>Ghost Baseline: {showGhostBaseline ? 'ON' : 'OFF'}</span>
          </button>
        )}

        {/* Compare / Diff Button */}
        <button
          onClick={() => setIsDiffModalOpen(true)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.3rem 0.75rem',
            borderRadius: '5px',
            fontSize: '0.72rem',
            fontWeight: 600,
            backgroundColor: isCustomScenario ? '#0284c7' : '#1e293b',
            color: isCustomScenario ? '#ffffff' : '#94a3b8',
            border: `1px solid ${isCustomScenario ? '#38bdf8' : '#334155'}`,
            boxShadow: isCustomScenario ? '0 0 10px rgba(2, 132, 199, 0.4)' : 'none',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <GitCompare size={14} />
          <span>{isCustomScenario ? 'Compare Diff' : 'Scenario Diff'}</span>
        </button>

        {/* Reset All Button (when scenario modified) */}
        {isCustomScenario && (
          <button
            onClick={resetAllToBaseline}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.25rem 0.55rem',
              borderRadius: '4px',
              fontSize: '0.7rem',
              fontWeight: 600,
              backgroundColor: '#1e293b',
              color: '#f87171',
              border: '1px solid #7f1d1d',
              cursor: 'pointer'
            }}
            title="Revert all fan movements back to Approved Baseline"
          >
            <RotateCcw size={13} />
            <span>Reset All</span>
          </button>
        )}

        <div style={{ width: '1px', height: '20px', backgroundColor: '#1e293b', margin: '0 0.2rem' }} />

        {/* Coordinate Origin Standard */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.2rem 0.55rem',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          backgroundColor: '#1e293b',
          color: '#94a3b8',
          border: '1px solid #334155'
        }}>
          <Compass size={13} color="#38bdf8" />
          <span>NW Origin</span>
        </div>

        {/* Evidence Badge (Must reflect source JSON strictly) */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.2rem 0.55rem',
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
          padding: '0.2rem 0.55rem',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          backgroundColor: isCustomScenario ? '#0c2738' : '#064e3b',
          color: isCustomScenario ? '#38bdf8' : '#34d399',
          border: `1px solid ${isCustomScenario ? '#0284c7' : '#065f46'}`
        }}>
          <Activity size={13} />
          <span style={{ textTransform: 'capitalize' }}>
            {isCustomScenario ? 'Scenario: Custom Sandbox' : 'Scenario: Baseline'}
          </span>
        </div>
      </div>
    </header>
  );
}
