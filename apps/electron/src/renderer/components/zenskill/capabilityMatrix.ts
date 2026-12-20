// 由 `python3 scripts/gen_capability_matrix.py --write` 生成，勿手改。
// 真相源：specs/design/dev_status_map_v1.yaml（capabilities 段）
export type ZsCapabilityStatus = 'existing' | 'planned' | 'todo'
export interface ZsCapabilityRow {
  name: string
  status: ZsCapabilityStatus
  evidence: string
}

export const ZS_CAPABILITY_MATRIX: readonly ZsCapabilityRow[] = [
  { name: '团队 Agent 存储（一条一文件 + 原子写 + 回读 sha256）', status: 'existing', evidence: 'zenskill/systems/team/agent_store.py' },
  { name: 'Agent 调用计量（uses / lastUsedAt）', status: 'existing', evidence: 'usage.jsonl + ws_server 每次建会话记一行' },
  { name: 'Agent 定义注入会话（system 段，不占轮次）', status: 'existing', evidence: 'zenskill/server/agent_definition.py' },
  { name: '成长看板 / 记忆分层 / 习惯自动化', status: 'existing', evidence: 'growth_dashboard · memory_layers_stats · habit_automation' },
  { name: '图标体系纳入 token（6 档 + 描边 + 来源 allowlist）', status: 'existing', evidence: 'specs/design/icon_code_map_v1.yaml + check_icon_code.py' },
  { name: '图标描边统一到 zen 1.5（666 处引用）', status: 'existing', evidence: '样式层归一：svg.lucide[stroke-width="2"]{stroke-width:1.5}；显式 1.75/2.5/3 保留为语义例外，由 check_icon_code 的第 7 条判据盯着' },
  { name: '五态组件真实覆盖（10 基元 / 25 检查点）', status: 'existing', evidence: 'button·icon-button·input·row·dialog·switch·select·tabs·textarea·command-item 全数在代码里命中；select 焦点态已由 focus 修为 focus-visible' },
  { name: '右栏上下文面板（280–480 可缩放）', status: 'existing', evidence: 'ChatPage 头部 PanelRight 开关 + RightContextPanel（280–480 拖宽持久化、会话信息、会话文件、本会话记忆、记忆全局层、本会话相关技能、技能图谱全局结构、历史会话）；会话级 skillSlugs（带入 + 发送并集落 index，4 条单测）；本会话记忆读 memory_layers_stats 的 session_slice（只认 session:<id> 标签，5 条单测）；历史会话读 sessionMetaMap（同项目、最近消息倒序、点击跳转）' },
  { name: '陪伴天数 / 会话数', status: 'existing', evidence: 'dashboard_summary 增 sessions_total / today_sessions / companion_days / companion_since（会话索引聚合纯函数 _session_aggregates，6 条单测）；助手页 C1 与设定快照接真（本机：18 段会话、10 天，自 2026-11-21）' },
  { name: 'MBTI 推断', status: 'todo', evidence: '缺推断数据源：既无 MBTI 自评/标注存储，也无按会话的行为特征切片；任何打分都会是伪推断，故不做，等有自评入口再启' },
  { name: '记忆「今日新增」读数', status: 'existing', evidence: 'memory_layers_stats 增 added_today（本地零点切分，L1+L2 有 created_at；L3 无写入时间显式 null）；助手页资产格显示「今日 +N」；3 条单测锁边界' },
  { name: '协同看板真读数', status: 'existing', evidence: 'collaboration_dashboard 增 collab 段：团队 Agent 定义/调用计量（总量·今日·用过几个）、已装技能、会话索引（优先 agent/gui-sessions，旧路径兜底）；图表 network/health/synergy 仍归独立技能图口径；协同页 C5 双行显示；4 条单测' },
  { name: 'GTD M2（SQLite 权威化）', status: 'planned', evidence: '冻结中：缺 TaskStore 协议定义，先定协议再启' },
  { name: 'gate_mode 由 warn 升 hard', status: 'planned', evidence: '现网允许 warn 通过，升级需先清零存量' },
]

export const ZS_CAPABILITY_SUMMARY = {
  total: 14,
  existing: 11,
  planned: 2,
  todo: 1,
} as const

export const ZS_CAPABILITY_SOURCE = 'specs/design/dev_status_map_v1.yaml'
