const http = require('http');

const BASE = 'http://localhost:3000/api';
let passed = 0;
let failed = 0;
const results = [];

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
      timeout: 5000,
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function assert(name, condition, detail) {
  if (condition) {
    passed++;
    results.push(`  ✅ ${name}`);
  } else {
    failed++;
    results.push(`  ❌ ${name} ${detail || ''}`);
  }
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function testBasicCRUD() {
  results.push('\n📋 基础 CRUD 测试');

  const store = await request('POST', '/stores', { name: '测试门店', address: '测试地址' });
  assert('创建门店', store.data.success, JSON.stringify(store.data));
  const storeId = store.data.data?.id;

  const pos = await request('POST', '/positions', { store_id: storeId, name: '收银员', min_staff: 2 });
  assert('创建岗位', pos.data.success, JSON.stringify(pos.data));
  const posId = pos.data.data?.id;

  const emp1 = await request('POST', '/employees', { store_id: storeId, name: '张三', phone: '13800001111', role: 'staff', position_ids: [posId] });
  assert('创建员工1', emp1.data.success, JSON.stringify(emp1.data));
  const emp1Id = emp1.data.data?.id;

  const emp2 = await request('POST', '/employees', { store_id: storeId, name: '李四', phone: '13800002222', role: 'staff', position_ids: [posId] });
  assert('创建员工2', emp2.data.success, JSON.stringify(emp2.data));
  const emp2Id = emp2.data.data?.id;

  const emp3 = await request('POST', '/employees', { store_id: storeId, name: '王五', phone: '13800003333', role: 'admin' });
  assert('创建员工3(管理员)', emp3.data.success, JSON.stringify(emp3.data));
  const emp3Id = emp3.data.data?.id;

  const shift1 = await request('POST', '/shifts', { store_id: storeId, name: '早班', start_time: '09:00', end_time: '18:00', is_cross_day: 0 });
  assert('创建早班', shift1.data.success, JSON.stringify(shift1.data));
  const shift1Id = shift1.data.data?.id;

  const shift2 = await request('POST', '/shifts', { store_id: storeId, name: '晚班', start_time: '14:00', end_time: '22:00', is_cross_day: 0 });
  assert('创建晚班', shift2.data.success, JSON.stringify(shift2.data));
  const shift2Id = shift2.data.data?.id;

  const shift3 = await request('POST', '/shifts', { store_id: storeId, name: '夜班', start_time: '22:00', end_time: '06:00', is_cross_day: 1 });
  assert('创建跨天夜班', shift3.data.success, JSON.stringify(shift3.data));
  const shift3Id = shift3.data.data?.id;

  const getStores = await request('GET', '/stores');
  assert('查询门店列表', getStores.data.success && getStores.data.data.length > 0);

  const getEmps = await request('GET', `/employees?store_id=${storeId}`);
  assert('按门店查询员工', getEmps.data.success && getEmps.data.data.length >= 3);

  return { storeId, posId, emp1Id, emp2Id, emp3Id, shift1Id, shift2Id, shift3Id };
}

async function testScheduleGeneration(ids) {
  results.push('\n📅 排班生成与冲突检测测试');

  const { storeId, emp1Id, emp2Id, posId, shift1Id, shift2Id } = ids;
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - today.getDay() + 1);
  const weekStart = monday.toISOString().slice(0, 10);

  const assignments = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10);
    assignments.push({ employee_id: emp1Id, position_id: posId, shift_id: shift1Id, date: dateStr });
  }
  for (let i = 0; i < 5; i++) {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10);
    assignments.push({ employee_id: emp2Id, position_id: posId, shift_id: shift2Id, date: dateStr });
  }

  const gen = await request('POST', '/schedules/generate-week', { store_id: storeId, week_start_date: weekStart, assignments });
  assert('生成周排班', gen.data.success, JSON.stringify(gen.data));
  assert('插入排班数量', gen.data.data?.inserted === 10, `inserted: ${gen.data.data?.inserted}`);

  const conflictAssignment = { employee_id: emp1Id, position_id: posId, shift_id: shift2Id, date: weekStart };
  const conflict = await request('POST', '/schedules', { store_id: storeId, employee_id: emp1Id, position_id: posId, shift_id: shift2Id, date: weekStart });
  assert('检测班次冲突', conflict.data.success === false || conflict.status === 409, JSON.stringify(conflict.data));

  const staffWarnings = gen.data.data?.staff_warnings;
  assert('最低岗位人数检测', Array.isArray(staffWarnings), `warnings: ${JSON.stringify(staffWarnings)}`);

  const getSched = await request('GET', `/schedules?store_id=${storeId}&date=${weekStart}`);
  assert('查询排班', getSched.data.success && getSched.data.data.length > 0);

  return { weekStart };
}

async function testCopyWeek(ids, weekStart) {
  results.push('\n📋 复制上周排班测试');

  const { storeId } = ids;
  const nextMonday = new Date(weekStart);
  nextMonday.setDate(nextMonday.getDate() + 7);
  const nextWeekStart = nextMonday.toISOString().slice(0, 10);

  const copy = await request('POST', '/schedules/copy-week', { store_id: storeId, from_week_start: weekStart, to_week_start: nextWeekStart });
  assert('复制上周排班', copy.data.success, JSON.stringify(copy.data));
  assert('复制排班数量', copy.data.data?.copied > 0, `copied: ${copy.data.data?.copied}`);

  return { nextWeekStart };
}

async function testAttendance(ids, weekStart) {
  results.push('\n⏰ 打卡与考勤异常测试');

  const { storeId, emp1Id, emp2Id, posId, shift1Id } = ids;
  const today = new Date().toISOString().slice(0, 10);

  const schedToday = await request('GET', `/schedules?store_id=${storeId}&date=${today}`);
  let scheduleId = null;
  if (schedToday.data.success && schedToday.data.data.length > 0) {
    const mySched = schedToday.data.data.find(s => s.employee_id === emp1Id);
    if (mySched) scheduleId = mySched.id;
  }

  const manualAtt = await request('POST', '/attendance/manual', {
    employee_id: emp1Id,
    schedule_id: scheduleId,
    clock_in: '09:20',
    clock_out: '18:30',
    date: today
  });
  assert('手动录入打卡(迟到)', manualAtt.data.success, JSON.stringify(manualAtt.data));

  const abnLate = await request('GET', `/abnormal?employee_id=${emp1Id}`);
  assert('检测迟到异常', abnLate.data.success && abnLate.data.data.some(a => a.type === 'late'), JSON.stringify(abnLate.data));

  const manualEarly = await request('POST', '/attendance/manual', {
    employee_id: emp2Id,
    clock_in: '09:00',
    clock_out: '17:30',
    date: today
  });
  assert('手动录入打卡(早退)', manualEarly.data.success, JSON.stringify(manualEarly.data));

  const abnEarly = await request('GET', `/abnormal?employee_id=${emp2Id}`);
  assert('检测早退异常', abnEarly.data.success && abnEarly.data.data.some(a => a.type === 'early'), JSON.stringify(abnEarly.data));

  const missingAtt = await request('POST', '/attendance/manual', {
    employee_id: emp1Id,
    date: '2026-01-01',
    clock_in: null,
    clock_out: null
  });
  assert('缺卡打卡', missingAtt.data.success, JSON.stringify(missingAtt.data));

  const abnMissing = await request('GET', `/abnormal?store_id=${storeId}&type=missing`);
  assert('检测缺卡异常', abnMissing.data.success, JSON.stringify(abnMissing.data));

  return { today };
}

async function testCrossDayShift(ids) {
  results.push('\n🌙 跨天班次测试');

  const { storeId, emp3Id, posId, shift3Id } = ids;
  const today = new Date().toISOString().slice(0, 10);

  const sched = await request('POST', '/schedules', {
    store_id: storeId, employee_id: emp3Id, position_id: posId, shift_id: shift3Id, date: today
  });
  assert('创建跨天排班', sched.data.success || sched.status === 409, JSON.stringify(sched.data));

  if (sched.data.success) {
    const crossAtt = await request('POST', '/attendance/manual', {
      employee_id: emp3Id,
      schedule_id: sched.data.data?.id,
      clock_in: '22:00',
      clock_out: '06:30',
      date: today
    });
    assert('跨天打卡', crossAtt.data.success, JSON.stringify(crossAtt.data));
  }
}

async function testLeaveApproval(ids) {
  results.push('\n📝 请假审批测试');

  const { storeId, emp1Id, emp2Id } = ids;
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const leave = await request('POST', '/leaves', {
    employee_id: emp1Id, store_id: storeId, type: 'sick', start_date: today, end_date: tomorrow, reason: '身体不适'
  });
  assert('提交请假', leave.data.success, JSON.stringify(leave.data));
  const leaveId = leave.data.data?.id;

  const pendingLeaves = await request('GET', `/leaves?store_id=${storeId}&status=pending`);
  assert('查询待审批请假', pendingLeaves.data.success, JSON.stringify(pendingLeaves.data));

  const approve = await request('PUT', `/leaves/${leaveId}/approve`, { approver_id: emp2Id });
  assert('批准请假', approve.data.success, JSON.stringify(approve.data));

  const approvedLeave = await request('GET', `/leaves?store_id=${storeId}`);
  assert('请假列表包含已批准', approvedLeave.data.success && approvedLeave.data.data.some(l => l.id === leaveId && l.status === 'approved'));

  const leave2 = await request('POST', '/leaves', {
    employee_id: emp2Id, store_id: storeId, type: 'personal', start_date: today, end_date: today, reason: '私人事务'
  });
  if (leave2.data.success) {
    const reject = await request('PUT', `/leaves/${leave2.data.data?.id}/reject`, { approver_id: emp1Id });
    assert('拒绝请假', reject.data.success, JSON.stringify(reject.data));
  }
}

async function testSwapApproval(ids, weekStart) {
  results.push('\n🔄 调班审批测试');

  const { storeId, emp1Id, emp2Id } = ids;

  const scheds = await request('GET', `/schedules?store_id=${storeId}`);
  assert('查询排班列表', scheds.data.success, JSON.stringify(scheds.data));

  const emp1Sched = scheds.data.data?.find(s => s.employee_id === emp1Id);
  const emp2Sched = scheds.data.data?.find(s => s.employee_id === emp2Id);

  if (emp1Sched && emp2Sched) {
    const swap = await request('POST', '/swaps', {
      requester_id: emp1Id, target_employee_id: emp2Id, requester_schedule_id: emp1Sched.id, target_schedule_id: emp2Sched.id, reason: '个人原因调班'
    });
    assert('提交调班', swap.data.success, JSON.stringify(swap.data));
    const swapId = swap.data.data?.id;

    if (swapId) {
      const approve = await request('PUT', `/swaps/${swapId}/approve`, { approver_id: 1 });
      assert('批准调班', approve.data.success, JSON.stringify(approve.data));

      const afterSched = await request('GET', `/schedules?store_id=${storeId}`);
      if (afterSched.data.success) {
        const s1 = afterSched.data.data.find(s => s.id === emp1Sched.id);
        const s2 = afterSched.data.data.find(s => s.id === emp2Sched.id);
        assert('调班后员工交换', s1 && s2 && s1.employee_id === emp2Id && s2.employee_id === emp1Id, `s1.emp=${s1?.employee_id}, s2.emp=${s2?.employee_id}`);
      }
    }
  } else {
    assert('提交调班(跳过-无足够排班)', false, '缺少排班数据');
  }
}

async function testStatistics(ids) {
  results.push('\n📊 统计看板测试');

  const { storeId } = ids;
  const today = new Date().toISOString().slice(0, 10);

  const rate = await request('GET', `/statistics/attendance-rate?store_id=${storeId}&start_date=2026-01-01&end_date=2026-12-31`);
  assert('出勤率统计', rate.data.success, JSON.stringify(rate.data));

  const summary = await request('GET', `/statistics/abnormal-summary?store_id=${storeId}&start_date=2026-01-01&end_date=2026-12-31`);
  assert('异常工时汇总', summary.data.success, JSON.stringify(summary.data));

  const gap = await request('GET', `/statistics/staff-gap?store_id=${storeId}&date=${today}`);
  assert('岗位缺口统计', gap.data.success, JSON.stringify(gap.data));

  const overtime = await request('GET', `/statistics/overtime-ranking?store_id=${storeId}&start_date=2026-01-01&end_date=2026-12-31`);
  assert('加班排行', overtime.data.success, JSON.stringify(overtime.data));

  const pending = await request('GET', `/statistics/pending-approvals?store_id=${storeId}`);
  assert('审批待办', pending.data.success, JSON.stringify(pending.data));

  const dashboard = await request('GET', `/statistics/dashboard?store_id=${storeId}&start_date=2026-01-01&end_date=${today}`);
  assert('综合看板', dashboard.data.success, JSON.stringify(dashboard.data));
}

async function testAbnormalHandling(ids) {
  results.push('\n⚠️ 异常工时处理测试');

  const { storeId } = ids;

  const abnList = await request('GET', `/abnormal?store_id=${storeId}&status=pending`);
  assert('查询待处理异常', abnList.data.success, JSON.stringify(abnList.data));

  if (abnList.data.data?.length > 0) {
    const abnId = abnList.data.data[0].id;
    const resolve = await request('PUT', `/abnormal/${abnId}/resolve`, { resolved_by: 'admin' });
    assert('处理异常', resolve.data.success, JSON.stringify(resolve.data));
  }

  const abnAll = await request('GET', `/abnormal?store_id=${storeId}`);
  if (abnAll.data.data?.length > 0) {
    const dismissId = abnAll.data.data.find(a => a.status === 'pending')?.id;
    if (dismissId) {
      const dismiss = await request('PUT', `/abnormal/${dismissId}/dismiss`, { resolved_by: 'admin' });
      assert('忽略异常', dismiss.data.success, JSON.stringify(dismiss.data));
    }
  }

  const abnFiltered = await request('GET', `/abnormal?store_id=${storeId}&type=late`);
  assert('按类型筛选异常', abnFiltered.data.success, JSON.stringify(abnFiltered.data));
}

async function testPageHTTP() {
  results.push('\n🌐 核心页面 HTTP 验证');

  const pages = [
    { name: '首页', path: '/' },
  ];

  for (const p of pages) {
    try {
      const res = await new Promise((resolve, reject) => {
        http.get(`http://localhost:3000${p.path}`, (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => resolve({ status: res.statusCode, data }));
        }).on('error', reject);
      });
      assert(`页面 ${p.name} (${p.path})`, res.status === 200, `status: ${res.status}`);
    } catch (e) {
      assert(`页面 ${p.name} (${p.path})`, false, e.message);
    }
  }

  const apiEndpoints = [
    { name: '门店列表', path: '/stores' },
    { name: '员工列表', path: '/employees' },
    { name: '岗位列表', path: '/positions' },
    { name: '班次列表', path: '/shifts' },
  ];

  for (const ep of apiEndpoints) {
    try {
      const res = await request('GET', ep.path);
      assert(`API ${ep.name}`, res.status === 200 && res.data.success, `status: ${res.status}`);
    } catch (e) {
      assert(`API ${ep.name}`, false, e.message);
    }
  }
}

async function runTests() {
  console.log('🚀 门店排班考勤与异常工时系统 - 接口验证');
  console.log('=' .repeat(60));

  try {
    const ids = await testBasicCRUD();
    const { weekStart } = await testScheduleGeneration(ids);
    await testCopyWeek(ids, weekStart);
    await testAttendance(ids, weekStart);
    await testCrossDayShift(ids);
    await testLeaveApproval(ids);
    await testSwapApproval(ids, weekStart);
    await testStatistics(ids);
    await testAbnormalHandling(ids);
    await testPageHTTP();
  } catch (e) {
    console.error('测试执行出错:', e);
    failed++;
  }

  console.log('\n' + '='.repeat(60));
  results.forEach(r => console.log(r));
  console.log('\n' + '='.repeat(60));
  console.log(`总计: ${passed + failed} 项, 通过: ${passed}, 失败: ${failed}`);
  console.log(failed === 0 ? '🎉 所有测试通过！' : '⚠️ 存在失败的测试');

  process.exit(failed > 0 ? 1 : 0);
}

runTests();
