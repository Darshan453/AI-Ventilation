import React from 'react';
import TopHeader from './components/TopHeader';
import LeftSidebar from './components/LeftSidebar';
import ViewportCanvas from './scene/ViewportCanvas';
import RightPanel from './components/RightPanel';
import ScenarioDiffModal from './components/ScenarioDiffModal';

export default function App() {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      width: '100vw',
      height: '100vh',
      backgroundColor: '#070b14',
      color: '#f8fafc',
      overflow: 'hidden',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    }}>
      {/* Top Header */}
      <TopHeader />

      {/* Main Workspace Layout */}
      <div style={{
        display: 'flex',
        flex: 1,
        height: 'calc(100vh - 56px)',
        overflow: 'hidden'
      }}>
        {/* Navigation Sidebar */}
        <LeftSidebar />

        {/* Central 3D Canvas Viewport */}
        <ViewportCanvas />

        {/* Right Telemetry / Inspector Panel */}
        <RightPanel />
      </div>

      {/* Scenario Diff Modal */}
      <ScenarioDiffModal />
    </div>
  );
}