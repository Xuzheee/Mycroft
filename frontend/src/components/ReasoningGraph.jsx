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
    return '#ef4444';
  }

  if (relation === 'effect') {
    return '#2563eb';
  }

  return '#64748b';
}

function certaintyNodeColor(certainty) {
  const value = Number(certainty || 0);

  if (value >= 80) {
    return '#fee2e2';
  }

  if (value >= 50) {
    return '#fef3c7';
  }

  return '#e2e8f0';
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
  const xGap = 260;
  const yGap = 120;

  for (const [depth, bucket] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    bucket.forEach((node, index) => {
      const certainty = Number(node.certainty || 50);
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
          borderRadius: 12,
          border: '1px solid #cbd5e1',
          background: certaintyNodeColor(certainty),
          color: '#0f172a',
          fontSize: 12,
          maxWidth: 220,
          padding: '10px 12px'
        }
      });
    });
  }

  const positionedEdges = sourceEdges.map((edge) => {
    const certainty = Number(edge.certainty || 50);
    const strokeWidth = 1 + Math.round((certainty / 100) * 4);

    return {
      id: edge.id,
      source: edge.from,
      target: edge.to,
      type: 'smoothstep',
      label: edge.label || edge.relation || '',
      markerEnd: {
        type: MarkerType.ArrowClosed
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
        fill: '#334155',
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
    return <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">暂无可视化推理节点。</div>;
  }

  return (
    <div className="space-y-3">
      <div className="h-[460px] rounded-xl border border-slate-200 bg-white">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          minZoom={0.25}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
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
          <MiniMap pannable zoomable />
          <Controls />
          <Background gap={24} color="#e2e8f0" />
        </ReactFlow>
      </div>

      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm text-slate-700">
        {selected ? (
          <div className="space-y-1">
            <p className="font-semibold text-slate-900">{selected.type === 'node' ? '节点详情' : '连线详情'}</p>
            <p>名称：{selected.label}</p>
            <p>确定性：{selected.certainty ?? '-'}%</p>
            <p>说明：{selected.detail}</p>
          </div>
        ) : (
          <p>点击图中的节点或连线可查看细节与证据。</p>
        )}
      </div>
    </div>
  );
}
