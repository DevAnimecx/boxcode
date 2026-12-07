import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { DebugStep, DebugValue } from '../store/useDebugStore';

export type VisualizerMode =
  | 'auto'
  | 'array'
  | 'stack'
  | 'queue'
  | 'deque'
  | 'linked-list'
  | 'doubly-linked-list'
  | 'binary-tree'
  | 'bst'
  | 'avl'
  | 'heap'
  | 'hash-table'
  | 'graph'
  | 'trie'
  | 'segment-tree'
  | 'union-find'
  | 'recursion'
  | 'memory';

interface DebugVisualizerProps {
  steps: DebugStep[];
  stepIndex: number;
  code: string;
  onStepForward?: () => void;
  onStepBackward?: () => void;
}

const MODE_LABELS: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'array', label: 'Array / Sort' },
  { id: 'recursion', label: 'Recursion Tree' },
  { id: 'linked-list', label: 'Linked List' },
  { id: 'doubly-linked-list', label: 'Doubly LL' },
  { id: 'stack', label: 'Stack' },
  { id: 'queue', label: 'Queue' },
  { id: 'deque', label: 'Deque' },
  { id: 'binary-tree', label: 'Binary Tree' },
  { id: 'bst', label: 'BST' },
  { id: 'avl', label: 'AVL Tree' },
  { id: 'heap', label: 'Heap' },
  { id: 'hash-table', label: 'Hash Table' },
  { id: 'graph', label: 'Graph BFS/DFS' },
  { id: 'trie', label: 'Trie' },
  { id: 'segment-tree', label: 'Segment Tree' },
  { id: 'union-find', label: 'Union-Find' },
  { id: 'memory', label: 'Memory (Stack/Heap)' },
];

function isLinkedNode(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && ('next' in v || 'val' in v || 'data' in v));
}

function isTreeNode(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && ('left' in v || 'right' in v));
}

function detectMode(step: DebugStep | undefined, code: string, steps: DebugStep[]): VisualizerMode {
  if (!step) return 'array';
  const lc = code.toLowerCase();
  const vars = step.variables;

  for (const [, v] of Object.entries(vars)) {
    if (isTreeNode(v.value)) {
      if (lc.includes('avl') || lc.includes('rotate') || lc.includes('height')) return 'avl';
      if (lc.includes('bst') || lc.includes('insert')) return 'bst';
      return 'binary-tree';
    }
    if (isLinkedNode(v.value) && 'next' in (v.value as Record<string, unknown>)) {
      if ('prev' in (v.value as Record<string, unknown>)) return 'doubly-linked-list';
      return 'linked-list';
    }
  }

  if (vars.adj || vars.graph || lc.includes('bfs') || lc.includes('dfs')) return 'graph';
  if (vars.trie || lc.includes('trie') || lc.includes('children')) return 'trie';
  if (vars.seg || vars.segtree || lc.includes('segment')) return 'segment-tree';
  if (vars.parent && (lc.includes('union') || lc.includes('find('))) return 'union-find';
  if (vars.heap || lc.includes('heapify') || lc.includes('sift')) return 'heap';
  if (vars.table || vars.buckets || lc.includes('hash')) return 'hash-table';
  if (vars.stack || lc.includes('stack')) return 'stack';
  if (vars.deque || lc.includes('deque')) return 'deque';
  if (vars.queue || vars.q || lc.includes('queue')) return 'queue';
  if (step.heap && step.heap.length > 0) return 'memory';

  // Recursion check: max stack depth > 1 across trace
  const hasRecursion = steps.some((s) => s.callStack.length > 1);
  const hasArray = Object.values(vars).some((v) => Array.isArray(v.value));
  if (hasRecursion && !hasArray) return 'recursion';
  if (hasArray) return 'array';
  if (hasRecursion) return 'recursion';
  return 'memory';
}

export function DebugVisualizer({
  steps,
  stepIndex,
  code,
  onStepForward,
  onStepBackward,
}: DebugVisualizerProps) {
  const [selectedMode, setSelectedMode] = useState<VisualizerMode>('auto');
  const [zoom, setZoom] = useState(1);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const pinchDistRef = useRef<number | null>(null);

  const step = steps[stepIndex];
  const prevStep = stepIndex > 0 ? steps[stepIndex - 1] : undefined;

  const activeMode: VisualizerMode = useMemo(() => {
    if (selectedMode !== 'auto') return selectedMode;
    return detectMode(step, code, steps);
  }, [selectedMode, step, code, steps]);

  // Pinch-to-zoom & horizontal swipe-to-step on canvas
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
      swipeRef.current = null;
    } else if (e.touches.length === 1) {
      swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / pinchDistRef.current;
      pinchDistRef.current = dist;
      setZoom((z) => Math.max(0.6, Math.min(2.4, Number((z * scale).toFixed(2)))));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    pinchDistRef.current = null;
    if (!swipeRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeRef.current.y;
    swipeRef.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) onStepForward?.();
      else onStepBackward?.();
    }
  };

  if (!step) {
    return (
      <div
        className="h-full flex items-center justify-center p-4 text-xs"
        style={{ color: 'var(--bc-text-secondary)' }}
      >
        Run Debug to visualize variables and data structures step by step.
      </div>
    );
  }

  // Extract first array / dict / node helpers
  const arrayEntries = Object.entries(step.variables).filter(
    ([k, v]) => !k.startsWith('__') && Array.isArray(v.value)
  );
  const primaryArrayEntry = arrayEntries[0];
  const primaryArr = (primaryArrayEntry?.[1].value as unknown[]) || [];
  const prevPrimaryArr = primaryArrayEntry
    ? ((prevStep?.variables[primaryArrayEntry[0]]?.value as unknown[]) || [])
    : [];

  // Index pointer variables (i, j, k, low, high, mid, pivot, left, right, curr)
  const indexPointers = Object.entries(step.variables)
    .filter(
      ([k, v]) =>
        ['i', 'j', 'k', 'low', 'high', 'mid', 'pivot', 'l', 'r', 'left', 'right', 'curr', 'idx', 'top', 'front', 'rear'].includes(
          k.toLowerCase()
        ) && typeof v.value === 'number'
    )
    .map(([k, v]) => ({ name: k, idx: v.value as number }));

  const renderSvgContent = () => {
    // 1. ARRAY / SORTING BAR CHART + BOXES
    if (activeMode === 'array') {
      const nums = primaryArr.map((x) => (typeof x === 'number' ? x : Number(x) || 0));
      const maxVal = Math.max(1, ...nums.map((n) => Math.abs(n)));
      const boxW = Math.min(48, Math.max(28, Math.floor(520 / Math.max(1, nums.length))));
      const gap = 6;
      const totalW = nums.length * (boxW + gap);
      const startX = Math.max(20, (580 - totalW) / 2);

      if (primaryArr.length === 0) {
        return (
          <text x="290" y="130" textAnchor="middle" fill="#8B8B9E" fontSize="13">
            No array detected at this step. Switch to Memory or Recursion Tree view.
          </text>
        );
      }

      return (
        <g>
          <text x="20" y="24" fill="#8B8B9E" fontSize="12" fontWeight="600">
            {primaryArrayEntry?.[0]}[{primaryArr.length}]
          </text>
          {primaryArr.map((rawVal, idx) => {
            const x = startX + idx * (boxW + gap);
            const num = typeof rawVal === 'number' ? rawVal : 1;
            const barH = Math.max(16, Math.round((Math.abs(num) / maxVal) * 110));
            const changed = JSON.stringify(rawVal) !== JSON.stringify(prevPrimaryArr[idx]);
            const pointedBy = indexPointers.filter((p) => p.idx === idx);
            const fill = changed
              ? '#34D399'
              : pointedBy.length > 0
                ? '#4F46E5'
                : '#2E2E42';

            return (
              <g key={idx} style={{ transition: 'all 200ms ease' }}>
                {/* Bar */}
                <rect
                  x={x}
                  y={155 - barH}
                  width={boxW}
                  height={barH}
                  rx={6}
                  fill={fill}
                  stroke={changed ? '#34D399' : 'rgba(255,255,255,0.14)'}
                />
                {/* Value box */}
                <rect
                  x={x}
                  y={164}
                  width={boxW}
                  height={30}
                  rx={6}
                  fill={changed ? 'rgba(52,211,153,0.18)' : '#1A1A24'}
                  stroke={changed ? '#34D399' : pointedBy.length ? '#818CF8' : 'rgba(255,255,255,0.12)'}
                />
                <text
                  x={x + boxW / 2}
                  y={183}
                  textAnchor="middle"
                  fill="#F5F5F5"
                  fontSize="12"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {String(rawVal)}
                </text>
                {/* Index */}
                <text x={x + boxW / 2} y={208} textAnchor="middle" fill="#8B8B9E" fontSize="10">
                  [{idx}]
                </text>
                {/* Pointer labels */}
                {pointedBy.map((p, pIdx) => (
                  <g key={p.name}>
                    <text
                      x={x + boxW / 2}
                      y={224 + pIdx * 14}
                      textAnchor="middle"
                      fill="#818CF8"
                      fontSize="11"
                      fontWeight="700"
                    >
                      ↑ {p.name}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </g>
      );
    }

    // 2. STACK / QUEUE / DEQUE
    if (activeMode === 'stack' || activeMode === 'queue' || activeMode === 'deque') {
      const items = primaryArr.length
        ? primaryArr
        : Object.values(step.variables)
            .filter((v) => !Array.isArray(v.value) && typeof v.value !== 'object')
            .slice(0, 6)
            .map((v) => v.value);

      if (activeMode === 'stack') {
        return (
          <g>
            <text x="290" y="24" textAnchor="middle" fill="#8B8B9E" fontSize="12" fontWeight="600">
              STACK (LIFO) · size {items.length}
            </text>
            <line x1="210" y1="45" x2="210" y2="230" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            <line x1="370" y1="45" x2="370" y2="230" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            <line x1="210" y1="230" x2="370" y2="230" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            {items.slice(0, 6).map((val, idx) => {
              const y = 194 - idx * 28;
              const isTop = idx === items.length - 1;
              return (
                <g key={idx}>
                  <rect
                    x="220"
                    y={y}
                    width="140"
                    height="24"
                    rx="6"
                    fill={isTop ? '#4F46E5' : '#222230'}
                    stroke="rgba(255,255,255,0.16)"
                  />
                  <text x="290" y={y + 16} textAnchor="middle" fill="#fff" fontSize="12">
                    {String(val)}
                  </text>
                  {isTop && (
                    <text x="382" y={y + 16} fill="#34D399" fontSize="11" fontWeight="600">
                      ← TOP
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      }

      // Queue / Deque
      return (
        <g>
          <text x="290" y="34" textAnchor="middle" fill="#8B8B9E" fontSize="12" fontWeight="600">
            {activeMode === 'deque' ? 'DEQUE (Double-Ended)' : 'QUEUE (FIFO)'} · size {items.length}
          </text>
          {items.slice(0, 8).map((val, idx) => {
            const x = 60 + idx * 62;
            const isFront = idx === 0;
            const isRear = idx === items.length - 1;
            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={100}
                  width={54}
                  height={44}
                  rx={8}
                  fill={isFront ? '#4F46E5' : isRear ? '#059669' : '#222230'}
                  stroke="rgba(255,255,255,0.18)"
                />
                <text x={x + 27} y={126} textAnchor="middle" fill="#fff" fontSize="13">
                  {String(val)}
                </text>
                {isFront && (
                  <text x={x + 27} y={88} textAnchor="middle" fill="#818CF8" fontSize="10">
                    FRONT
                  </text>
                )}
                {isRear && (
                  <text x={x + 27} y={162} textAnchor="middle" fill="#34D399" fontSize="10">
                    {activeMode === 'deque' ? 'REAR ↔' : 'REAR'}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      );
    }

    // 3. LINKED LIST & DOUBLY LINKED LIST
    if (activeMode === 'linked-list' || activeMode === 'doubly-linked-list') {
      const nodes: Array<{ val: string; active?: boolean }> = [];
      const headEntry = Object.entries(step.variables).find(([, v]) => isLinkedNode(v.value));
      if (headEntry) {
        let cur: any = headEntry[1].value;
        let guard = 0;
        while (cur && typeof cur === 'object' && guard < 8) {
          nodes.push({ val: String(cur.val ?? cur.data ?? cur.value ?? '?') });
          cur = cur.next;
          guard++;
        }
      } else if (primaryArr.length) {
        for (const x of primaryArr.slice(0, 7)) nodes.push({ val: String(x) });
      }

      if (nodes.length === 0) {
        return (
          <text x="290" y="130" textAnchor="middle" fill="#8B8B9E" fontSize="13">
            No linked list nodes in current scope yet.
          </text>
        );
      }

      return (
        <g>
          <text x="24" y="28" fill="#8B8B9E" fontSize="12" fontWeight="600">
            {activeMode === 'doubly-linked-list' ? 'DOUBLY LINKED LIST' : 'SINGLY LINKED LIST'}
          </text>
          {nodes.map((n, idx) => {
            const x = 36 + idx * 82;
            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={96}
                  width={54}
                  height={38}
                  rx={8}
                  fill={idx === 0 ? '#4F46E5' : '#222230'}
                  stroke="rgba(255,255,255,0.2)"
                />
                <text x={x + 27} y={120} textAnchor="middle" fill="#fff" fontSize="13">
                  {n.val}
                </text>
                {idx < nodes.length - 1 && (
                  <>
                    <line
                      x1={x + 54}
                      y1={115}
                      x2={x + 80}
                      y2={115}
                      stroke="#34D399"
                      strokeWidth="2"
                    />
                    <polygon points={`${x + 80},115 ${x + 73},110 ${x + 73},120`} fill="#34D399" />
                    {activeMode === 'doubly-linked-list' && (
                      <polygon points={`${x + 56},122 ${x + 63},117 ${x + 63},127`} fill="#818CF8" />
                    )}
                  </>
                )}
              </g>
            );
          })}
          <text x={36 + nodes.length * 82 + 4} y={120} fill="#8B8B9E" fontSize="12">
            → NULL
          </text>
        </g>
      );
    }

    // 4. BINARY TREE / BST / AVL / HEAP / SEGMENT TREE
    if (
      activeMode === 'binary-tree' ||
      activeMode === 'bst' ||
      activeMode === 'avl' ||
      activeMode === 'heap' ||
      activeMode === 'segment-tree'
    ) {
      // Build hierarchical nodes from tree object OR heap/segment array
      interface TNode {
        label: string;
        x: number;
        y: number;
        px?: number;
        py?: number;
        badge?: string;
      }
      const rendered: TNode[] = [];
      const treeEntry = Object.entries(step.variables).find(([, v]) => isTreeNode(v.value));

      const layoutObjTree = (node: any, x: number, y: number, spread: number, px?: number, py?: number, depth = 0) => {
        if (!node || typeof node !== 'object' || depth > 3) return;
        const val = node.val ?? node.data ?? node.key ?? '?';
        const bf = activeMode === 'avl' && node.height !== undefined ? `h:${node.height}` : undefined;
        rendered.push({ label: String(val), x, y, px, py, badge: bf });
        if (node.left) layoutObjTree(node.left, x - spread, y + 54, spread / 1.9, x, y, depth + 1);
        if (node.right) layoutObjTree(node.right, x + spread, y + 54, spread / 1.9, x, y, depth + 1);
      };

      if (treeEntry) {
        layoutObjTree(treeEntry[1].value, 290, 48, 120);
      } else {
        const arr = primaryArr.length ? primaryArr : [10, 5, 15, 2, 7, 12, 20];
        const layoutArr = (idx: number, x: number, y: number, spread: number, px?: number, py?: number) => {
          if (idx >= arr.length || idx > 14) return;
          rendered.push({ label: String(arr[idx]), x, y, px, py });
          layoutArr(2 * idx + 1, x - spread, y + 54, spread / 1.9, x, y);
          layoutArr(2 * idx + 2, x + spread, y + 54, spread / 1.9, x, y);
        };
        layoutArr(0, 290, 48, 120);
      }

      return (
        <g>
          <text x="20" y="24" fill="#8B8B9E" fontSize="12" fontWeight="600">
            {activeMode.toUpperCase()}
          </text>
          {rendered.map((n, i) =>
            n.px !== undefined && n.py !== undefined ? (
              <line
                key={`e_${i}`}
                x1={n.px}
                y1={n.py}
                x2={n.x}
                y2={n.y}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="2"
              />
            ) : null
          )}
          {rendered.map((n, i) => (
            <g key={`n_${i}`}>
              <circle
                cx={n.x}
                cy={n.y}
                r={18}
                fill={i === 0 ? '#4F46E5' : '#222230'}
                stroke="#34D399"
                strokeWidth={i === 0 ? 2 : 1.2}
              />
              <text x={n.x} y={n.y + 4} textAnchor="middle" fill="#fff" fontSize="12">
                {n.label}
              </text>
              {n.badge && (
                <text x={n.x + 20} y={n.y - 10} fill="#FBBF24" fontSize="10">
                  {n.badge}
                </text>
              )}
            </g>
          ))}
        </g>
      );
    }

    // 5. HASH TABLE
    if (activeMode === 'hash-table') {
      const buckets = Object.entries(step.variables).find(([, v]) => typeof v.value === 'object' && v.value !== null);
      const entries = buckets
        ? Array.isArray(buckets[1].value)
          ? (buckets[1].value as unknown[]).map((v, i) => [String(i), v] as const)
          : Object.entries(buckets[1].value as Record<string, unknown>)
        : [
            ['0', 'alice'],
            ['1', null],
            ['2', 'bob → eve'],
            ['3', 'kai'],
          ];

      return (
        <g>
          <text x="24" y="26" fill="#8B8B9E" fontSize="12" fontWeight="600">
            HASH TABLE BUCKETS
          </text>
          {entries.slice(0, 6).map(([k, val], idx) => {
            const y = 44 + idx * 32;
            return (
              <g key={k}>
                <rect x="28" y={y} width="64" height="24" rx="6" fill="#4F46E5" />
                <text x="60" y={y + 16} textAnchor="middle" fill="#fff" fontSize="11">
                  [{k}]
                </text>
                <line x1="92" y1={y + 12} x2="122" y2={y + 12} stroke="#34D399" strokeWidth="1.8" />
                <rect
                  x="122"
                  y={y}
                  width="220"
                  height="24"
                  rx="6"
                  fill="#222230"
                  stroke="rgba(255,255,255,0.14)"
                />
                <text x="134" y={y + 16} fill={val === null ? '#6B7280' : '#F5F5F5'} fontSize="11">
                  {val === null ? 'empty' : JSON.stringify(val)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // 6. GRAPH (BFS / DFS WAVE)
    if (activeMode === 'graph') {
      const adjVar = Object.values(step.variables).find(
        (v) => v.value && typeof v.value === 'object' && !Array.isArray(v.value)
      );
      const visitedVal = step.variables.visited?.value;
      const visitedSet = new Set(
        Array.isArray(visitedVal) ? visitedVal.map(String) : []
      );
      const adj: Record<string, unknown[]> = adjVar
        ? (adjVar.value as Record<string, unknown[]>)
        : { A: ['B', 'C'], B: ['D'], C: ['D', 'E'], D: [], E: [] };

      const keys = Object.keys(adj).slice(0, 8);
      const coords = keys.map((_, idx) => {
        const angle = (idx / Math.max(1, keys.length)) * Math.PI * 2 - Math.PI / 2;
        return { x: 290 + Math.cos(angle) * 95, y: 132 + Math.sin(angle) * 80 };
      });

      return (
        <g>
          <text x="20" y="24" fill="#8B8B9E" fontSize="12" fontWeight="600">
            GRAPH BFS/DFS · Visited: {visitedSet.size}
          </text>
          {keys.map((u, i) =>
            (Array.isArray(adj[u]) ? adj[u] : []).map((v) => {
              const j = keys.indexOf(String(v));
              if (j === -1) return null;
              return (
                <line
                  key={`${u}-${v}`}
                  x1={coords[i].x}
                  y1={coords[i].y}
                  x2={coords[j].x}
                  y2={coords[j].y}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="2"
                />
              );
            })
          )}
          {keys.map((u, i) => {
            const isVis = visitedSet.has(u);
            return (
              <g key={u}>
                <circle
                  cx={coords[i].x}
                  cy={coords[i].y}
                  r={19}
                  fill={isVis ? '#059669' : '#222230'}
                  stroke={isVis ? '#34D399' : '#818CF8'}
                  strokeWidth="2"
                />
                <text x={coords[i].x} y={coords[i].y + 4} textAnchor="middle" fill="#fff" fontSize="12">
                  {u}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // 7. TRIE & UNION-FIND
    if (activeMode === 'trie' || activeMode === 'union-find') {
      const items = primaryArr.length ? primaryArr : [0, 1, 2, 3, 4];
      return (
        <g>
          <text x="20" y="24" fill="#8B8B9E" fontSize="12" fontWeight="600">
            {activeMode === 'trie' ? 'TRIE PREFIX TREE' : 'UNION-FIND COMPONENTS'}
          </text>
          {items.slice(0, 7).map((p, idx) => {
            const x = 48 + idx * 72;
            return (
              <g key={idx}>
                <circle cx={x} cy={120} r={20} fill="#222230" stroke="#818CF8" strokeWidth="1.6" />
                <text x={x} y={124} textAnchor="middle" fill="#fff" fontSize="12">
                  {idx}
                </text>
                <text x={x} y={156} textAnchor="middle" fill="#34D399" fontSize="10">
                  parent: {String(p)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // 8. RECURSION TREE (Built dynamically from steps[0..stepIndex])
    if (activeMode === 'recursion') {
      const nodes: Array<{ label: string; depth: number; idx: number; active: boolean }> = [];
      let prevDepth = 0;
      for (let i = 0; i <= stepIndex; i++) {
        const s = steps[i];
        const d = s.callStack.length;
        if (s.event === 'call' || d > prevDepth || i === 0) {
          const top = s.callStack[0];
          const args = top
            ? Object.entries(top.locals)
                .filter(([k]) => !k.startsWith('__'))
                .slice(0, 2)
                .map(([, v]) => v.display)
                .join(',')
            : '';
          nodes.push({
            label: `${s.funcName}(${args})`,
            depth: d,
            idx: nodes.length,
            active: i === stepIndex,
          });
        }
        prevDepth = d;
      }

      const shown = nodes.slice(-12);
      return (
        <g>
          <text x="20" y="24" fill="#8B8B9E" fontSize="12" fontWeight="600">
            RECURSION TREE · {shown.length} calls
          </text>
          {shown.map((n, i) => {
            const x = 60 + (i % 4) * 130;
            const y = 52 + Math.min(3, n.depth - 1) * 52;
            return (
              <g key={n.idx}>
                <rect
                  x={x - 52}
                  y={y - 16}
                  width={104}
                  height={32}
                  rx={8}
                  fill={n.active ? '#4F46E5' : '#222230'}
                  stroke={n.active ? '#34D399' : 'rgba(255,255,255,0.18)'}
                />
                <text x={x} y={y + 4} textAnchor="middle" fill="#fff" fontSize="11">
                  {n.label.slice(0, 16)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // 9. MEMORY VIEW (STACK & HEAP)
    const stackVars = Object.entries(step.variables).filter(([k]) => !k.startsWith('__')).slice(0, 7);
    const heapBlocks = step.heap || [];

    return (
      <g>
        <text x="24" y="24" fill="#818CF8" fontSize="12" fontWeight="700">
          STACK ({step.funcName})
        </text>
        <text x="320" y="24" fill="#34D399" fontSize="12" fontWeight="700">
          HEAP ({heapBlocks.length} blocks)
        </text>

        {stackVars.map(([name, v], idx) => {
          const y = 38 + idx * 28;
          return (
            <g key={name}>
              <rect
                x="24"
                y={y}
                width="260"
                height="24"
                rx="6"
                fill="#1A1A24"
                stroke="rgba(255,255,255,0.14)"
              />
              <text x="34" y={y + 16} fill="#A5B4FC" fontSize="11">
                {name}
              </text>
              <text x="140" y={y + 16} fill="#F5F5F5" fontSize="11">
                {v.display.slice(0, 16)}
              </text>
              <text x="276" y={y + 16} textAnchor="end" fill="#6B7280" fontSize="10">
                {v.address || 'stack'}
              </text>
            </g>
          );
        })}

        {heapBlocks.length === 0 ? (
          <text x="320" y="54" fill="#6B7280" fontSize="11">
            No dynamic heap allocations yet.
          </text>
        ) : (
          heapBlocks.slice(0, 6).map((hb, idx) => {
            const y = 38 + idx * 32;
            return (
              <g key={hb.id}>
                <rect
                  x="320"
                  y={y}
                  width="230"
                  height="26"
                  rx="6"
                  fill={hb.freed ? 'rgba(107,114,128,0.15)' : 'rgba(52,211,153,0.14)'}
                  stroke={hb.freed ? '#6B7280' : '#34D399'}
                />
                <text x="330" y={y + 17} fill="#F5F5F5" fontSize="11">
                  {hb.label} ({hb.sizeBytes}B) · {hb.freed ? 'FREED' : 'LIVE'}
                </text>
              </g>
            );
          })
        )}
      </g>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--bc-bg)' }}>
      {/* Structure Selector + Zoom Controls */}
      <div
        className="px-2.5 py-1.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          {MODE_LABELS.map((m) => {
            const isActive =
              selectedMode === m.id || (selectedMode === 'auto' && m.id === activeMode);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMode(m.id)}
                className="px-2 py-1 rounded-md text-[11px] font-medium shrink-0 transition-colors"
                style={{
                  backgroundColor:
                    selectedMode === m.id
                      ? 'var(--bc-primary)'
                      : isActive
                        ? 'rgba(79,70,229,0.2)'
                        : 'transparent',
                  color:
                    selectedMode === m.id
                      ? '#fff'
                      : isActive
                        ? '#A5B4FC'
                        : 'var(--bc-text-secondary)',
                }}
              >
                {m.id === 'auto' ? `Auto (${activeMode})` : m.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            className="p-1 rounded border"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1 rounded border"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            aria-label="Reset zoom"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
            className="p-1 rounded border"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* SVG Canvas (Swipe left/right to step, pinch to zoom) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-2 touch-pan-y"
      >
        <svg
          viewBox="0 0 580 250"
          className="w-full h-full max-h-[290px] select-none transition-transform duration-150"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
        >
          {renderSvgContent()}
        </svg>
      </div>

      {/* Swipe / Pinch Hint */}
      <div
        className="px-3 py-1 border-t text-[11px] flex items-center justify-between shrink-0"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border)',
          color: 'var(--bc-text-secondary)',
        }}
      >
        <span>Swipe canvas to step · Pinch to zoom</span>
        <span className="font-mono-code">
          Step {stepIndex + 1}/{steps.length}
        </span>
      </div>
    </div>
  );
}
