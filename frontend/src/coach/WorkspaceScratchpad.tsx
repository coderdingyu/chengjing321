import { useMemo, useState } from "react";
import { Code2, GitBranch, Plus, SendHorizontal, Trash2, X } from "lucide-react";
import { Button, Tag } from "../ui/core";

type Lang = "Java" | "Python" | "TypeScript" | "Go" | "SQL" | "伪代码";

type DiagramNode = { id: string; label: string; kind: "client" | "service" | "store" | "queue" };
type DiagramEdge = { from: string; to: string; label: string };

const CODE_TEMPLATES: Record<Lang, string> = {
  Java: `public int solve(int[] nums, int target) {\n  // 1. 边界条件校验\n  if (nums == null || nums.length == 0) return -1;\n  // 2. 核心逻辑\n  return 0;\n}`,
  Python: `def solve(nums: list[int], target: int) -> int:\n  # 1. 边界条件校验\n  if not nums:\n    return -1\n  # 2. 核心逻辑\n  return 0`,
  TypeScript: `export function solve(nums: number[], target: number): number {\n  if (!nums.length) return -1;\n  return 0;\n}`,
  Go: `func solve(nums []int, target int) int {\n  if len(nums) == 0 {\n    return -1\n  }\n  return 0\n}`,
  SQL: `SELECT user_id, COUNT(*) AS order_cnt\nFROM orders\nWHERE created_at >= CURRENT_DATE - INTERVAL 7 DAY\nGROUP BY user_id\nHAVING COUNT(*) >= 3\nORDER BY order_cnt DESC\nLIMIT 20;`,
  伪代码: `1. 输入校验与幂等键检查\n2. Redis 原子预扣减库存\n3. 写入本地消息表 / 发送事务消息\n4. 异步消费落库 + 定时对账兜底`,
};

const DIAGRAM_PRESETS: Record<string, { name: string; nodes: DiagramNode[]; edges: DiagramEdge[] }> = {
  seckill: {
    name: "高并发秒杀链路",
    nodes: [
      { id: "n1", label: "客户端", kind: "client" },
      { id: "n2", label: "API 网关(限流)", kind: "service" },
      { id: "n3", label: "Redis 预扣库存", kind: "store" },
      { id: "n4", label: "Kafka 异步队列", kind: "queue" },
      { id: "n5", label: "订单库 MySQL", kind: "store" },
    ],
    edges: [
      { from: "n1", to: "n2", label: "HTTPS" },
      { from: "n2", to: "n3", label: "Lua 原子扣减" },
      { from: "n3", to: "n4", label: "削峰入队" },
      { from: "n4", to: "n5", label: "幂等落库" },
    ],
  },
  cache: {
    name: "缓存一致性与降级",
    nodes: [
      { id: "n1", label: "业务服务", kind: "service" },
      { id: "n2", label: "本地缓存", kind: "store" },
      { id: "n3", label: "Redis 集群", kind: "store" },
      { id: "n4", label: "MySQL 主从", kind: "store" },
      { id: "n5", label: "Canal Binlog", kind: "queue" },
    ],
    edges: [
      { from: "n1", to: "n2", label: "L1 读取" },
      { from: "n2", to: "n3", label: "Miss 回源" },
      { from: "n3", to: "n4", label: "互斥锁重建" },
      { from: "n4", to: "n5", label: "异步删缓存" },
    ],
  },
  frontend: {
    name: "前端微应用与 BFF",
    nodes: [
      { id: "n1", label: "React 工作台", kind: "client" },
      { id: "n2", label: "CDN / 静态缓存", kind: "store" },
      { id: "n3", label: "BFF 聚合网关", kind: "service" },
      { id: "n4", label: "下游微服务", kind: "service" },
    ],
    edges: [
      { from: "n1", to: "n2", label: "资源加载" },
      { from: "n1", to: "n3", label: "API/SSE" },
      { from: "n3", to: "n4", label: "并行裁剪" },
    ],
  },
};

const NODE_STYLE: Record<DiagramNode["kind"], { fill: string; stroke: string; badge: string }> = {
  client: { fill: "#FFF4EE", stroke: "#FF7A59", badge: "入口" },
  service: { fill: "#EFF7FF", stroke: "#4AA3E8", badge: "服务" },
  store: { fill: "#EEFBF4", stroke: "#2FBF8F", badge: "存储" },
  queue: { fill: "#FFF9E6", stroke: "#E5A600", badge: "队列" },
};

export function WorkspaceScratchpad({
  open,
  onClose,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (formatted: string) => void;
}) {
  const [tab, setTab] = useState<"code" | "board">("code");

  // Code / SQL tab state
  const [lang, setLang] = useState<Lang>("Java");
  const [code, setCode] = useState(CODE_TEMPLATES.Java);
  const [timeComplexity, setTimeComplexity] = useState("O(n)");
  const [spaceComplexity, setSpaceComplexity] = useState("O(1)");
  const [codeNotes, setCodeNotes] = useState("");

  // Architecture whiteboard state
  const [nodes, setNodes] = useState<DiagramNode[]>(DIAGRAM_PRESETS.seckill.nodes);
  const [edges, setEdges] = useState<DiagramEdge[]>(DIAGRAM_PRESETS.seckill.edges);
  const [newNodeLabel, setNewNodeLabel] = useState("");
  const [newNodeKind, setNewNodeKind] = useState<DiagramNode["kind"]>("service");
  const [edgeFrom, setEdgeFrom] = useState("n1");
  const [edgeTo, setEdgeTo] = useState("n2");
  const [edgeLabel, setEdgeLabel] = useState("RPC / 调用");
  const [boardNotes, setBoardNotes] = useState("");

  const layout = useMemo(() => {
    const cols = Math.min(3, Math.max(1, nodes.length));
    const cellW = 200;
    const cellH = 98;
    const positioned = nodes.map((node, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return {
        ...node,
        x: 24 + col * cellW,
        y: 24 + row * cellH,
        w: 152,
        h: 52,
      };
    });
    const rows = Math.max(1, Math.ceil(nodes.length / cols));
    return {
      nodes: positioned,
      width: Math.max(460, cols * cellW + 24),
      height: Math.max(140, rows * cellH + 34),
    };
  }, [nodes]);

  if (!open) return null;

  function insertCode() {
    const clean = code.trim();
    if (!clean) return;
    const parts = [
      `【实操代码 · ${lang}｜时间复杂度 ${timeComplexity || "待说明"} · 空间复杂度 ${spaceComplexity || "待说明"}】`,
      clean,
    ];
    if (codeNotes.trim()) {
      parts.push(`【边界与实现说明】${codeNotes.trim()}`);
    }
    onInsert(parts.join("\n"));
    onClose();
  }

  function insertBoard() {
    if (!nodes.length) return;
    const nodeMap = new Map(nodes.map((n) => [n.id, n.label]));
    const flowLines = edges
      .filter((e) => nodeMap.has(e.from) && nodeMap.has(e.to))
      .map((e) => `${nodeMap.get(e.from)} --(${e.label || "调用"})--> ${nodeMap.get(e.to)}`);
    const parts = [
      `【系统架构白板设计】`,
      `核心组件：${nodes.map((n) => `${n.label}[${NODE_STYLE[n.kind].badge}]`).join("、")}`,
      flowLines.length ? `数据与调用链路：\n${flowLines.join("\n")}` : "",
      boardNotes.trim() ? `【容错、瓶颈与取舍】${boardNotes.trim()}` : "",
    ].filter(Boolean);
    onInsert(parts.join("\n"));
    onClose();
  }

  function addNode() {
    const label = newNodeLabel.trim();
    if (!label || nodes.length >= 9) return;
    const id = `n${Date.now().toString(36).slice(-4)}`;
    const nextNodes = [...nodes, { id, label, kind: newNodeKind }];
    setNodes(nextNodes);
    if (nodes.length > 0) {
      setEdges((prev) => [...prev, { from: nodes[nodes.length - 1].id, to: id, label: "流转" }]);
    }
    setNewNodeLabel("");
  }

  function removeNode(id: string) {
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
  }

  function addEdge() {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    setEdges((prev) => [...prev, { from: edgeFrom, to: edgeTo, label: edgeLabel.trim() || "调用" }]);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="面试实操代码与架构白板"
    >
      <div className="w-full max-w-[920px] max-h-[88vh] rounded-xl4 bg-surface border border-line shadow-lift flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag tone="coral">实战演练台</Tag>
            <div className="inline-flex p-1 rounded-full bg-cream border border-line">
              <button
                type="button"
                onClick={() => setTab("code")}
                className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition ${
                  tab === "code" ? "bg-surface text-coral-600 shadow-soft" : "text-ink-2 hover:text-ink"
                }`}
              >
                <Code2 size={14} />
                代码 / SQL 编辑器
              </button>
              <button
                type="button"
                onClick={() => setTab("board")}
                className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition ${
                  tab === "board" ? "bg-surface text-coral-600 shadow-soft" : "text-ink-2 hover:text-ink"
                }`}
              >
                <GitBranch size={14} />
                系统架构白板
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭实操演练台"
            className="w-8 h-8 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-cream transition"
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "code" ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["Java", "Python", "TypeScript", "Go", "SQL", "伪代码"] as Lang[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setLang(item);
                        setCode(CODE_TEMPLATES[item]);
                      }}
                      className={`h-8 px-3 rounded-full text-[12px] font-semibold border transition ${
                        lang === item
                          ? "bg-coral-50 border-coral-300 text-coral-700"
                          : "bg-cream/60 border-line text-ink-2 hover:text-ink"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[12px]">
                  <label className="inline-flex items-center gap-1 text-ink-2">
                    <span>时间</span>
                    <input
                      value={timeComplexity}
                      onChange={(e) => setTimeComplexity(e.target.value)}
                      className="w-20 h-7 px-2 rounded-lg border border-line bg-cream text-ink font-mono text-[12px]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-ink-2">
                    <span>空间</span>
                    <input
                      value={spaceComplexity}
                      onChange={(e) => setSpaceComplexity(e.target.value)}
                      className="w-20 h-7 px-2 rounded-lg border border-line bg-cream text-ink font-mono text-[12px]"
                    />
                  </label>
                </div>
              </div>

              <textarea
                aria-label="代码或 SQL 编辑区"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const next = `${code.slice(0, start)}  ${code.slice(end)}`;
                    setCode(next);
                    window.requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 2;
                    });
                  }
                }}
                rows={11}
                spellCheck={false}
                className="w-full rounded-2xl border border-line bg-[#1c1816] text-[#f7ede4] font-mono text-[13px] leading-relaxed p-4 outline-none focus:border-coral-400 resize-y"
              />

              <input
                value={codeNotes}
                onChange={(e) => setCodeNotes(e.target.value)}
                placeholder="补充边界用例、索引走法或并发安全说明（选填）…"
                className="w-full h-10 px-3.5 rounded-xl border border-line bg-cream/60 text-[13px] text-ink outline-none focus:border-coral-300"
              />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-ink-3">快速模板：</span>
                {Object.entries(DIAGRAM_PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setNodes(preset.nodes);
                      setEdges(preset.edges);
                    }}
                    className="h-7 px-3 rounded-full bg-cream border border-line hover:border-coral-300 text-[12px] font-medium text-ink-2 hover:text-ink transition"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>

              {/* Live SVG Architecture Canvas */}
              <div className="rounded-2xl border border-line bg-cream/40 p-3 overflow-x-auto">
                <svg
                  width={layout.width}
                  height={layout.height}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className="mx-auto block"
                >
                  <defs>
                    <marker
                      id="cj-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#C89E89" />
                    </marker>
                  </defs>
                  {edges.map((e, i) => {
                    const a = layout.nodes.find((n) => n.id === e.from);
                    const b = layout.nodes.find((n) => n.id === e.to);
                    if (!a || !b) return null;
                    const x1 = a.x + a.w / 2;
                    const y1 = a.y + a.h / 2;
                    const x2 = b.x + b.w / 2;
                    const y2 = b.y + b.h / 2;
                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2;
                    return (
                      <g key={`${e.from}-${e.to}-${i}`}>
                        <line
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke="#C89E89"
                          strokeWidth="1.8"
                          markerEnd="url(#cj-arrow)"
                        />
                        {e.label && (
                          <text
                            x={mx}
                            y={my - 5}
                            textAnchor="middle"
                            fontSize="10.5"
                            fill="#6A5A52"
                          >
                            {e.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {layout.nodes.map((n) => {
                    const st = NODE_STYLE[n.kind];
                    return (
                      <g key={n.id}>
                        <rect
                          x={n.x}
                          y={n.y}
                          width={n.w}
                          height={n.h}
                          rx={14}
                          fill={st.fill}
                          stroke={st.stroke}
                          strokeWidth={1.6}
                        />
                        <text
                          x={n.x + n.w / 2}
                          y={n.y + 21}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill={st.stroke}
                        >
                          {st.badge}
                        </text>
                        <text
                          x={n.x + n.w / 2}
                          y={n.y + 39}
                          textAnchor="middle"
                          fontSize="12.5"
                          fontWeight="600"
                          fill="#2B211D"
                        >
                          {n.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Node & Edge Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-line bg-cream/40 p-3 space-y-2">
                  <div className="text-[12px] font-semibold text-ink">添加架构节点（最多 9 个）</div>
                  <div className="flex items-center gap-2">
                    <select
                      value={newNodeKind}
                      onChange={(e) => setNewNodeKind(e.target.value as DiagramNode["kind"])}
                      className="h-8 px-2 rounded-lg border border-line bg-surface text-[12px] text-ink"
                    >
                      <option value="client">入口</option>
                      <option value="service">服务</option>
                      <option value="store">存储</option>
                      <option value="queue">队列</option>
                    </select>
                    <input
                      value={newNodeLabel}
                      onChange={(e) => setNewNodeLabel(e.target.value)}
                      placeholder="例如：风控服务 / 读库"
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-line bg-surface text-[12.5px] text-ink"
                    />
                    <Button size="sm" variant="outline" icon={<Plus size={13} />} onClick={addNode}>
                      添加
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {nodes.map((n) => (
                      <span
                        key={n.id}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface border border-line text-[11.5px] text-ink-2"
                      >
                        {n.label}
                        <button
                          type="button"
                          onClick={() => removeNode(n.id)}
                          aria-label={`删除 ${n.label}`}
                          className="text-ink-3 hover:text-coral-600"
                        >
                          <Trash2 size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-line bg-cream/40 p-3 space-y-2">
                  <div className="text-[12px] font-semibold text-ink">添加调用连线</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={edgeFrom}
                      onChange={(e) => setEdgeFrom(e.target.value)}
                      className="h-8 px-2 rounded-lg border border-line bg-surface text-[12px] text-ink"
                    >
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                    <span className="text-[12px] text-ink-3">→</span>
                    <select
                      value={edgeTo}
                      onChange={(e) => setEdgeTo(e.target.value)}
                      className="h-8 px-2 rounded-lg border border-line bg-surface text-[12px] text-ink"
                    >
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={edgeLabel}
                      onChange={(e) => setEdgeLabel(e.target.value)}
                      placeholder="协议/动作"
                      className="w-24 h-8 px-2 rounded-lg border border-line bg-surface text-[12px] text-ink"
                    />
                    <Button size="sm" variant="outline" onClick={addEdge}>
                      连线
                    </Button>
                  </div>
                </div>
              </div>

              <input
                value={boardNotes}
                onChange={(e) => setBoardNotes(e.target.value)}
                placeholder="补充单点容灾、限流熔断、数据一致性与核心取舍说明…"
                className="w-full h-10 px-3.5 rounded-xl border border-line bg-cream/60 text-[13px] text-ink outline-none focus:border-coral-300"
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-line bg-cream/35 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-ink-3">
            附入回答后，AI 面试官会直接围绕你的代码边界、复杂度或架构单点故障展开追问。
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<SendHorizontal size={14} />}
              onClick={tab === "code" ? insertCode : insertBoard}
            >
              {tab === "code" ? "将代码附入回答草稿" : "将架构图附入回答草稿"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
