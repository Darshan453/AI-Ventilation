import { create } from 'zustand';

export const useAppStore = create((set) => ({
  // Navigation
  activeView: 'overview',
  setActiveView: (view) => set({ activeView: view }),

  // 3D Viewport Controls
  cameraMode: 'orbit',
  setCameraMode: (mode) => set({ cameraMode: mode }),

  // Inspection & Selection
  selectedObject: null,
  setSelectedObject: (obj) => set({ selectedObject: obj }),

  // Factory Model & Scenario state
  currentFactory: 'zone_pilot_alpha',
  setCurrentFactory: (factoryId) => set({ currentFactory: factoryId }),

  activeScenario: 'baseline',
  setActiveScenario: (scenario) => set({ activeScenario: scenario }),
}));

