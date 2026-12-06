<script setup lang="ts">
import { computed } from 'vue'
import { type Row, date } from './api'
const props = defineProps<{ account: Row }>()
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—'
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : '—'
const verification = (value: unknown) => value === true ? '已核验' : value === false ? '未核验' : '未返回'
const evidenceLabel = computed(() => props.account.insufficientEvidence === true ? '履约记录较少' : props.account.insufficientEvidence === false ? '已有履约记录' : '记录待更新')
const growth = computed(() => {
  const value = props.account.growth
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.minimumEvidence !== 'number' || !Number.isFinite(value.minimumEvidence) || value.minimumEvidence <= 0
    || !Number.isInteger(value.referenceProgress) || value.referenceProgress < 0 || value.referenceProgress > 100
    || !['LIMITED', 'REFERENCE', 'AVAILABLE'].includes(value.recordStatus)
    || typeof value.emailVerified !== 'boolean' || typeof value.phoneVerified !== 'boolean'
    || !Number.isInteger(value.observationDays) || value.observationDays < 0) return null
  return value
})
const calibrationLabels: Record<string,string> = {CANDIDATE:'规则计分运行中，参数待样本校准',CALIBRATED:'参数已完成样本校准',VALIDATED:'参数已验证'}
const calibrationLabel = computed(() => calibrationLabels[String(props.account.calibrationStatus)] || '参数校准状态待更新')
const referenceLabel = computed(() => growth.value?.recordStatus === 'LIMITED' ? '记录量较少' : ['REFERENCE','AVAILABLE'].includes(growth.value?.recordStatus) ? '已达参考门槛' : '未返回')
</script>
<template>
  <div class="evidence-summary">
    <div class="evidence-heading"><div><span>当前履约分</span><strong>{{number(account.bayesianScore)}}<small> / 100</small></strong></div><el-tag type="info">{{evidenceLabel}}</el-tag></div>
    <div class="evidence-grid"><div v-for="stat in [['正证据 r',account.positiveEvidence],['负证据 f',account.negativeEvidence],['证据量 N',account.evidenceAmount]]" :key="String(stat[0])"><span>{{stat[0]}}</span><strong>{{number(stat[1])}}</strong></div></div>
    <el-descriptions :column="2" size="small"><el-descriptions-item label="规则版本">{{account.algorithmVersion || '—'}}</el-descriptions-item><el-descriptions-item label="半衰期">{{account.halfLifeDays ?? '—'}} 日</el-descriptions-item><el-descriptions-item label="计算时间">{{date(account.asOf)}}</el-descriptions-item><el-descriptions-item label="完成交易">{{account.orderCount ?? '—'}} 笔</el-descriptions-item></el-descriptions>
    <p v-if="account.creditAssessment?.summary" class="note">{{account.creditAssessment.summary}}</p>
    <div class="growth-summary">
      <h4>信用分析</h4>
      <el-descriptions :column="2" size="small" border><el-descriptions-item label="有效履约">{{count(account.fulfillmentPoints)}} 笔</el-descriptions-item><el-descriptions-item label="确认违约">{{count(account.penaltyPoints)}} 笔</el-descriptions-item><el-descriptions-item label="邮箱核验">{{verification(growth?.emailVerified)}}</el-descriptions-item><el-descriptions-item label="手机核验">{{verification(growth?.phoneVerified)}}</el-descriptions-item><el-descriptions-item label="记录参考度">{{referenceLabel}}</el-descriptions-item><el-descriptions-item label="观察期">{{growth ? growth.observationDays+' 天' : '—'}}</el-descriptions-item></el-descriptions>
      <template v-if="growth"><el-progress :percentage="growth.referenceProgress" color="var(--brand-accent-ink)"/><p class="note">参考门槛为 {{growth.minimumEvidence}} 有效证据量。进度表示记录积累程度，不代表信用好坏；账号核验不直接加分。</p></template><p v-else class="note">信用分析尚未返回，请刷新后查看。</p>
    </div>
    <el-alert :title="calibrationLabel" type="info" :closable="false" show-icon/><p class="rule">{{account.ruleText}}</p>
    <p class="note">当前分数随证据衰减重算；下方区分履约证据与历史分数快照，证据数量不等于直接加减分。</p>
  </div>
</template>
<style scoped>
.evidence-summary{flex:1;min-width:0}.evidence-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}.evidence-heading span,.evidence-grid span{font-size:12px;color:var(--brand-muted)}.evidence-heading strong{display:block;font-size:34px;color:var(--brand-ink);margin-top:8px}.evidence-heading small{font-weight:400;color:var(--brand-muted);font-size:12px}.evidence-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:20px 0}.evidence-grid strong{display:block;font-size:21px;font-weight:500;margin-top:6px}.growth-summary{margin:12px 0 18px}.growth-summary h4{font-size:14px;margin:0 0 12px}.growth-summary :deep(.el-progress){margin-top:14px}.rule,.note{font-size:12px;line-height:1.8;color:var(--brand-muted);max-width:none;margin:12px 0 0}.note{color:var(--brand-muted)}@media(max-width:650px){.evidence-grid{gap:8px}.evidence-heading{flex-wrap:wrap}}
</style>