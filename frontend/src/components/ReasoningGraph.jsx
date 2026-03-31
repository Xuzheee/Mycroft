import { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

function relationColor(relation) {
  if (relation === 'cause') {
    return '#fb7185';
  }

  if (relation === 'effect') {
    return '#22d3ee';
  }

  return '#64748b';
}

function certaintyNodePalette(certainty) {
  const value = Number(certainty || 0);

  if (value >= 80) {
    return {
      background: 'rgba(20, 83, 45, 0.88)',
      border: '1px solid rgba(74, 222, 128, 0.38)',
      color: '#dcfce7'
    };
  }

  if (value >= 50) {
    return {
      background: 'rgba(120, 53, 15, 0.88)',
      border: '1px solid rgba(251, 191, 36, 0.38)',
      color: '#fef3c7'
    };
  }

  return {
    background: 'rgba(30, 41, 59, 0.92)',
    border: '1px solid rgba(100, 116, 139, 0.42)',
    color: '#e2e8f0'
  };
}

function buildDepthMap(nodes, edges) {
  const nodeIds = nodes.map((node) => node.id);
  const incoming = new Map(nodeIds.map((id) => [id, 0]));
  const outgoing = new Map(nodeIds.map((id) => [id, []]));
  const depth = new Map(nodeIds.map((id) => [id, 0]));

  for (const edge of edges) {
    if (!incoming.has(edge.from) || !incoming.has(edge.to)) {
      continue;
    }

    incoming.set(edge.to, incoming.get(edge.to) + 1);
    outgoing.get(edge.from).push(edge.to);
  }

  const queue = [];
  for (const id of nodeIds) {
    if (incoming.get(id) === 0) {
      queue.push(id);
    }
  }

  const visited = new Set();

  while (queue.length > 0) {
    const current = queue.shift();
    visited.add(current);

    for (const next of outgoing.get(current) || []) {
      const nextDepth = Math.max(depth.get(next) || 0, (depth.get(current) || 0) + 1);
      depth.set(next, nextDepth);
      incoming.set(next, incoming.get(next) - 1);

      if (incoming.get(next) === 0) {
        queue.push(next);
      }
    }
  }

  for (const id of nodeIds) {
    if (!visited.has(id)) {
      depth.set(id, 0);
    }
  }

  return depth;
}

function buildFlowElements(graph) {
  const sourceNodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const sourceEdges = Array.isArray(graph?.edges) ? graph.edges : [];

  if (sourceNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const depthMap = buildDepthMap(sourceNodes, sourceEdges);
  const groups = new Map();

  for (const node of sourceNodes) {
    const depth = depthMap.get(node.id) || 0;
    if (!groups.has(depth)) {
      groups.set(depth, []);
    }

    groups.get(depth).push(node);
  }

  for (const bucket of groups.values()) {
    bucket.sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'zh-CN'));
  }

  const positionedNodes = [];
  const xGap = 270;
  const yGap = 126;

  for (const [depth, bucket] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    bucket.forEach((node, index) => {
      const certainty = Number(node.certainty || 50);
      const palette = certaintyNodePalette(certainty);
      positionedNodes.push({
        id: node.id,
        data: {
          label: node.label,
          certainty,
          type: node.type
        },
        position: {
          x: depth * xGap,
          y: index * yGap
        },
        style: {
          borderRadius: 18,
          border: palette.border,
          background: palette.background,
          color: palette.color,
          fontSize: 12,
          maxWidth: 236,
          padding: '12px 14px',
          boxShadow: '0 18px 38px rgba(2, 6, 23, 0.22)'
        }
      });
    });
  }

  const positionedEdges = sourceEdges.map((edge) => {
    const certainty = Number(edge.certainty || 50);
    const strokeWidth = 1 + Math.round((certainty / 100) * 3);

    return {
      id: edge.id,
      source: edge.from,
      target: edge.to,
      type: 'smoothstep',
      label: edge.label || edge.relation || '',
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: relationColor(edge.relation)
      },
      data: {
        relation: edge.relation,
        certainty,
        evidence: edge.evidence || ''
      },
      style: {
        stroke: relationColor(edge.relation),
        strokeWidth
      },
      labelStyle: {
        fill: '#cbd5e1',
        fontSize: 10,
        fontWeight: 600
      }
    };
  });

  return {
    nodes: positionedNodes,
    edges: positionedEdges
  };
}

export function ReasoningGraph({ graph }) {
  const [selected, setSelected] = useState(null);
  const { nodes, edges } = useMemo(() => buildFlowElements(graph), [graph]);

  if (nodes.length === 0) {
    return <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-sm text-slate-500">暂无可视化推理节点。</div>;
  }

  return (
    <div className="space-y-3">
      <div className="h-[460px] overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/88">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          minZoom={0.25}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
          style={{ background: 'linear-gradient(180deg, rgba(2,6,23,0.96) 0%, rgba(15,23,42,0.92) 100%)' }}
          onNodeClick={(_, node) => {
            setSelected({
              type: 'node',
              label: node.data?.label,
              certainty: node.data?.certainty,
              detail: node.data?.type || 'event'
            });
          }}
          onEdgeClick={(_, edge) => {
            setSelected({
              type: 'edge',
              label: edge.label || edge.data?.relation || 'relation',
              certainty: edge.data?.certainty,
              detail: edge.data?.evidence || '暂无证据描述'
            });
          }}
        >
          <MiniMap
            pannable
            zoomable
            style={{ background: '#0f172a', border: '1px solid rgba(51,65,85,0.72)' }}
            nodeStrokeColor={() => '#1e293b'}
            nodeColor={() => '#22d3ee'}
          />
          <Controls
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(51, 65, 85, 0.72)',
              borderRadius: 12,
              overflow: 'hidden'
            }}
          />
          <Background gap={24} color="rgba(71,85,105,0.38)" />
        </ReactFlow>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-sm text-slate-300">
        {selected ? (
          <div className="space-y-2">
            <p className="font-semibold text-slate-50">{selected.type === 'node' ? '节点详情' : '连线详情'}</p>
            <p>名称：{selected.label}</p>
            <p>确定性：{selected.certainty ?? '-'}%</p>
            <p>说明：{selected.detail}</p>
          </div>
        ) : (
          <p className="text-slate-500">点击图中的节点或连线可查看细节与证据。</p>
        )}
      </div>
    </div>
  );
}
