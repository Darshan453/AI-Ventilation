import React from 'react';
import { 
  LayoutDashboard, 
  Box, 
  Activity, 
  Wind, 
  Sliders, 
  FileText, 
  HelpCircle,
  ExternalLink
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'factory', label: 'Factory Model', icon: Box },
  { id: 'sensors', label: 'Sensors', icon: Activity },
  { id: 'ventilation', label: 'Ventilation', icon: Wind },
  { id: 'optimization', label: 'Optimization', icon: Sliders },
  { id: 'reports', label: 'Reports', icon: FileText },
];

export default function LeftSidebar() {
  const { activeView, setActiveView } = useAppStore();

  return (
    <aside style={{
      width: '210px',
      backgroundColor: '#0c1220',
      borderRight: '1px solid #1e293b',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '0.75rem 0',
      userSelect: 'none'
    }}>
      {/* Primary Navigation */}
      <div>
        <div style={{
          padding: '0.4rem 1rem',
          fontSize: '0.65rem',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          fontWeight: 700,
          color: '#64748b'
        }}>
          Navigation
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0 0.5rem' }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '6px',
                  border: 'none',
                  background: isActive ? '#1e293b' : 'transparent',
                  color: isActive ? '#38bdf8' : '#94a3b8',
                  fontSize: '0.8rem',
                  fontWeight: isActive ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease',
                  outline: 'none',
                  width: '100%'
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = '#162032';
                    e.currentTarget.style.color = '#f1f5f9';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = '#94a3b8';
                  }
                }}
              >
                <Icon size={16} color={isActive ? '#38bdf8' : '#64748b'} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Info / Version */}
      <div style={{
        padding: '0.75rem 1rem',
        borderTop: '1px solid #1e293b',
        fontSize: '0.68rem',
        color: '#64748b'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
          <span style={{ fontWeight: 600, color: '#94a3b8' }}>Step 1 Scaffolding</span>
          <span style={{ color: '#10b981' }}>v0.1.0</span>
        </div>
        <div style={{ fontSize: '0.62rem', color: '#475569' }}>
          Three.js + React Three Fiber
        </div>
      </div>
    </aside>
  );
}

