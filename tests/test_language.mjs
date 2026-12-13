import test from 'node:test'
import assert from 'node:assert/strict'
import {label, setLanguage, t} from '../public/i18n.js'
import {defaultPlan, forEngine, readPlan} from '../public/people.js'
import {buildSimulation} from '../public/simulation.js'
import {describeGate} from '../public/gates.js'
import {analyzeQueues} from '../public/bottlenecks.js'

test('Translate only the display names of built-in stops, people and routes', () => {
  try {
    setLanguage('zh')
    assert.equal(label('AI Screening Room 1'), 'AI 初筛室 1')
    assert.equal(label('AI Investigation Room 2'), 'AI 深度检查室 2')
    assert.equal(label('Patient 02'), '患者 02')
    assert.equal(label('New Stop 2'), '新站点 2')
    assert.equal(label('North 门口'), 'North 门口')
    assert.equal(label('Patient lounge'), 'Patient lounge')
    assert.equal(t('Select', '选择'), '选择')
    setLanguage('en')
    assert.equal(label('AI Investigation Room 2'), 'AI Investigation Room 2')
    assert.equal(label('自助取单'), '自助取单')
    assert.equal(t('Select', '选择'), 'Select')
  } finally {
    setLanguage('en')
  }
})

test('Changing language keeps queue times, gate references and saved values intact', () => {
  const plan = defaultPlan()
  plan.capacity['Pre-consultation'] = 1
  plan.durations['Pre-consultation'] = 15
  plan.people[2].name = 'Taylor 陈'
  plan.people[2].gate = {at:'pre', after:'exit', who:plan.people[0].id, delay:2}
  const before = structuredClone(plan)
  const results = () => {
    const sim = buildSimulation(forEngine(plan))
    const analysis = analyzeQueues(sim)
    return [sim.seconds, analysis.peak, analysis.totalWait, analysis.totalHold]
  }
  const baseline = results()
  assert.ok(baseline[2] > 0)
  for (const lang of ['zh', 'en']) {
    setLanguage(lang)
    assert.deepEqual(results(), baseline)
    assert.deepEqual(readPlan(plan), before)
    const description = describeGate(plan, plan.people[2], String)
    assert.ok(description.includes(lang === 'zh' ? '患者 01' : 'Patient 01'))
  }
  assert.deepEqual(plan, before)
})
