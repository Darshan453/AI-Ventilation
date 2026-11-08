import React, { useMemo } from 'react';
import { Line, Edges } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';
import { generateWallSegments, generateStructuralColumns, generateRoofTrusses } from '../utils/factoryGeometry';

/**
 * FactoryStructure renders the physical building shell:
 * - Bright, clean industrial epoxy concrete floor with metric perimeter
 * - Segmented walls with true geometric gaps for openings
 * - Structural perimeter columns with clean bevels (zero diagonal clutter)
 * - Roof trusses at clear ceiling height (Y = H)
 * - Optional ceiling slab
 */
export default function FactoryStructure() {
  const factoryData = useAppStore((state) => state.factoryData);
  const wallDisplayMode = useAppStore((state) => state.wallDisplayMode);
  const showCeiling = useAppStore((state) => state.showCeiling);
  const showTrusses = useAppStore((state) => state.showTrusses);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const openings = factoryData?.openings || [];
  const { length_m: L, width_m: W, height_m: H } = dimensions;

  // Generate wall segments with actual physical gaps
  const wallSegments = useMemo(() => {
    if (wallDisplayMode === 'hidden') return [];

    const isCutaway = wallDisplayMode === 'cutaway';
    const northSegs = generateWallSegments('north', dimensions, openings, false);
    const southSegs = generateWallSegments('south', dimensions, openings, isCutaway);
    const westSegs = generateWallSegments('west', dimensions, openings, false);
    const eastSegs = generateWallSegments('east', dimensions, openings, isCutaway);

    return [...northSegs, ...southSegs, ...westSegs, ...eastSegs];
  }, [dimensions, openings, wallDisplayMode]);

  // Structural columns and trusses
  const columns = useMemo(() => generateStructuralColumns(dimensions, 6.0), [dimensions]);
  const trusses = useMemo(() => generateRoofTrusses(dimensions, 6.0), [dimensions]);

  const isWireframe = wallDisplayMode === 'wireframe';

  // Clean rectangular floor boundary points (strictly NO diagonal triangulation lines)
  const floorBoundaryPoints = useMemo(() => [
    [0, 0.01, 0],
    [L, 0.01, 0],
    [L, 0.01, W],
    [0, 0.01, W],
    [0, 0.01, 0],
  ], [L, W]);

  return (
    <group name="factory_structural_shell">
      {/* 1. Industrial Polished Epoxy Floor (Increased brightness for superior interior visibility) */}
      <mesh
        position={[L / 2, -0.01, W / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[L, W]} />
        <meshStandardMaterial
          color={isWireframe ? '#0f172a' : '#222d3d'}
          roughness={0.5}
          metalness={0.15}
        />
      </mesh>

      {/* Clean floor perimeter boundary outline (Zero diagonals) */}
      <Line
        points={floorBoundaryPoints}
        color="#38bdf8"
        lineWidth={2.5}
      />

      {/* 2. Wall Segments (with actual opening gaps) */}
      {wallSegments.map((seg) => (
        <mesh
          key={seg.id}
          position={seg.position}
          castShadow
          receiveShadow
        >
          <boxGeometry args={seg.size} />
          <meshStandardMaterial
            color="#2a374a"
            roughness={0.7}
            metalness={0.2}
          />
          {/* Crisp structural edge borders without internal diagonals */}
          <Edges color="#475569" threshold={15} />
        </mesh>
      ))}

      {/* 3. Structural Columns with clean outer edges */}
      {columns.map((col) => (
        <mesh
          key={col.id}
          position={col.position}
          castShadow
          receiveShadow
        >
          <boxGeometry args={col.size} />
          <meshStandardMaterial
            color="#3b485d"
            roughness={0.4}
            metalness={0.5}
          />
          <Edges color="#64748b" threshold={15} />
        </mesh>
      ))}

      {/* 4. Structural Roof Trusses at Y = H */}
      {showTrusses && trusses.map((truss) => (
        <mesh
          key={truss.id}
          position={truss.position}
          castShadow
        >
          <boxGeometry args={truss.size} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.4}
            metalness={0.6}
          />
          <Edges color="#64748b" threshold={15} />
        </mesh>
      ))}

      {/* 5. Optional Ceiling Slab */}
      {showCeiling && (
        <mesh
          position={[L / 2, H, W / 2]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <planeGeometry args={[L, W]} />
          <meshStandardMaterial
            color="#1e293b"
            roughness={0.9}
            metalness={0.1}
            side={2}
          />
        </mesh>
      )}
    </group>
  );
}
