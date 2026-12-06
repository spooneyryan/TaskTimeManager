// Run with NODE_PATH pointing to a Playwright installation, then: node tests/task_manager.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  const url = pathToFileURL(path.resolve(__dirname, '../task_time_manager_v14.html')).href;
  await page.addInitScript(() => {
    if (sessionStorage.getItem('testSeeded')) return;
    sessionStorage.setItem('testSeeded', 'true');
    localStorage.clear();
    localStorage.setItem('simpleTaskTimeManager.v14', JSON.stringify({
      tasks: [{ id: 'legacy-task', name: 'Existing timed task', minutes: 20 }],
      routines: [{ id: 'old-routine', name: 'Existing routine', tasks: [{ name: 'Routine step', minutes: 5 }] }],
      accumulatedElapsedMs: 120000, theme: 'dark', pxPerMinute: 8
    }));
  });
  await page.goto(url);
  assert.equal(await page.evaluate(() => tasks.length), 1);
  assert.equal(await page.evaluate(() => accumulatedElapsedMs), 120000);
  assert.equal(await page.evaluate(() => allTasks[0].scheduledDay), await page.evaluate(() => dateKey(new Date())));
  assert.equal(await page.evaluate(() => routines[0].name), 'Existing routine');
  console.log('PASS legacy migration, theme, routines, elapsed progress');

  await page.locator('#taskListTab').click();
  await page.locator('#taskName').fill('Long term project');
  await page.locator('#taskMinutes').fill('45');
  await page.locator('#taskForm button[type=submit]').click();
  assert.equal(await page.evaluate(() => allTasks.length), 2);
  assert.equal(await page.evaluate(() => allTasks[1].scheduledDay), null);
  assert.equal(await page.evaluate(() => tasks.length), 1);
  const projectId = await page.evaluate(() => allTasks[1].id);
  await page.locator(`[data-task-id="${projectId}"]`).getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.locator('#taskEditor');
  await editor.locator('[name=priority]').selectOption('urgent');
  await editor.locator('[name=dueDate]').fill('2026-11-05');
  await editor.locator('[name=occursOn]').fill('2026-11-01');
  await editor.locator('[name=scheduledDay]').fill('2026-11-02');
  await editor.locator('[name=scheduledTime]').fill('09:30');
  await editor.locator('[name=blockers]').fill('Approval\n[x] Draft ready');
  await editor.getByRole('button', { name: 'Save task' }).click();
  assert.equal(await page.locator('#taskDialog').isVisible(), false);
  assert.equal(await page.evaluate(id => allTasks.find(t => t.id === id).scheduledTime, projectId), '09:30');
  await page.locator('#selectedDay').fill('2026-11-02');
  await page.locator('#selectedDay').dispatchEvent('change');
  assert.equal(await page.locator('#taskList .task').count(), 1);
  assert.equal(await page.evaluate(() => dayState().startTime), '09:30');
  assert.equal(await page.evaluate(() => getTaskBounds(0).endMs), 45 * 60000);
  console.log('PASS task fields, blockers, day selection, explicit time');

  // Drag events exercise both drop surfaces, including their DataTransfer payload.
  await page.locator('#taskName').fill('Second task');
  await page.locator('#taskMinutes').fill('15');
  await page.locator('#taskForm button[type=submit]').click();
  const secondId = await page.evaluate(() => allTasks.at(-1).id);
  await page.evaluate(id => {
    const source = document.querySelector(`[data-task-id="${id}"]`);
    const destination = document.querySelector(`[data-day="${selectedDay}"]`);
    const dataTransfer = new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    destination.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer }));
    destination.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
    document.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
  }, secondId);
  assert.equal(await page.locator('#dayTasks .planner-card').count(), 1);
  await page.locator('#schedulerTab').click();
  await page.evaluate(id => {
    const source = document.querySelector(`#dayTasks [data-task-id="${id}"]`);
    const dataTransfer = new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    const clientY = board.getBoundingClientRect().top + 90 * pxPerMinute;
    board.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer, clientY }));
    document.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
  }, secondId);
  assert.equal(await page.evaluate(id => allTasks.find(t => t.id === id).scheduledTime, secondId), '10:15');
  assert.equal(await page.locator('#taskList .task').count(), 2);
  assert.equal(await page.evaluate(() => getTaskBounds(1).startMs), 45 * 60000);
  console.log('PASS drag to day, snapped timeline insertion and timer bounds');

  await page.locator('#taskListTab').click();
  await page.locator(`#currentTasks [data-task-id="${secondId}"]`).getByRole('button', { name: 'Edit', exact: true }).click();
  await editor.locator('[name=scheduledTime]').fill('10:00');
  await editor.getByRole('button', { name: 'Save task' }).click();
  assert.match(await page.locator('#editorError').textContent(), /overlaps/);
  await editor.locator('[name=scheduledTime]').fill('23:55');
  await editor.getByRole('button', { name: 'Save task' }).click();
  assert.match(await page.locator('#editorError').textContent(), /midnight/);
  await page.locator('#cancelEditorBtn').click();
  assert.equal(await page.evaluate(id => allTasks.find(t => t.id === id).scheduledTime, secondId), '10:15');
  console.log('PASS overlap and midnight validation, failed edits preserve state');

  await page.locator(`#currentTasks [data-task-id="${secondId}"]`).getByRole('button', { name: 'Edit', exact: true }).click();
  await editor.locator('[name=scheduledTime]').fill('11:00');
  await editor.getByRole('button', { name: 'Save task' }).click();
  assert.equal(await page.evaluate(() => getCurrentTaskInfo(60 * 60000).nextTask.name), 'Second task');
  assert.equal(await page.evaluate(() => getCurrentTaskInfo(60 * 60000).task), null);
  console.log('PASS intentional times and gaps remain available in Edit');

  await page.locator('#currentTasks input[type=checkbox]').first().check();
  await page.reload();
  assert.equal(await page.evaluate(() => selectedDay), '2026-11-02');
  assert.equal(await page.evaluate(id => allTasks.find(t => t.id === id).blockers.every(b => b.resolved), projectId), true);
  assert.equal(await page.locator('#taskList .task').count(), 2);
  console.log('PASS browser storage round trip and resolved blockers');

  await page.locator('#newTaskBtn').click();
  await editor.locator('[name=name]').fill('Monthly review');
  await editor.locator('[name=minutes]').fill('30');
  await editor.locator('[name=occursOn]').fill('2027-01-31');
  await editor.locator('[name=scheduledDay]').fill('2027-01-31');
  await editor.locator('[name=dueDate]').fill('2027-01-31');
  await editor.locator('[name=frequency]').selectOption('monthly');
  await editor.getByRole('button', { name: 'Save task' }).click();
  const recurringId = await page.evaluate(() => allTasks.find(t => t.name === 'Monthly review').id);
  await page.locator(`#currentTasks [data-task-id="${recurringId}"]`).getByRole('button', { name: 'Complete', exact: true }).click();
  assert.equal(await page.evaluate(id => Boolean(allTasks.find(t => t.id === id).completedAt), recurringId), true);
  assert.equal(await page.evaluate(() => allTasks.find(t => t.name === 'Monthly review' && !t.completedAt).occursOn), '2027-02-28');
  await page.evaluate(() => doneTask(allTasks.find(t => t.name === 'Monthly review' && !t.completedAt).id));
  assert.equal(await page.evaluate(() => allTasks.find(t => t.name === 'Monthly review' && !t.completedAt).occursOn), '2027-03-31');
  assert.equal(await page.evaluate(() => nextOccurrence('2028-02-29', { frequency: 'yearly', interval: 4 }, 29)), '2032-02-29');
  assert.equal(await page.evaluate(() => nextOccurrence('2026-10-22', { frequency: 'weekly', interval: 2 }, 22)), '2026-11-05');
  console.log('PASS explicit completion archives, recurrence, month ends, leap years');

  await page.locator('#archiveToggleBtn').click();
  assert.equal(await page.locator('#currentTasks .planner-card').count(), 2);
  await page.locator('#currentTasks').getByRole('button', { name: 'Restore', exact: true }).first().click();
  assert.equal(await page.locator('#currentTasks .planner-card').count(), 1);
  await page.locator('#archiveToggleBtn').click();
  await page.locator('#taskSearch').fill('long term');
  assert.equal(await page.locator('#currentTasks .planner-card').count(), 1);
  await page.locator('#taskSearch').fill('');
  console.log('PASS archive restore and search');

  const recurringCount = await page.evaluate(() => allTasks.length);
  await page.evaluate(id => doneTask(id), recurringId);
  assert.equal(await page.evaluate(() => allTasks.length), recurringCount, 'Re-completing a restored occurrence must not duplicate its successor');
  console.log('PASS restoring a recurring task does not duplicate the next occurrence');

  const downloadEvent = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  const download = await downloadEvent;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const buffer = Buffer.concat(chunks);
  const exported = JSON.parse(buffer);
  assert.equal(exported.version, 15);
  assert.equal(exported.allTasks.length, await page.evaluate(() => allTasks.length));
  assert.ok(exported.allTasks.some(t => t.completedAt));
  assert.ok(exported.days['2026-11-02']);
  await page.evaluate(() => { allTasks = []; refreshTimeline(); save(); renderPlanner(); renderTaskList(); });
  await page.locator('#importFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
  await page.waitForFunction(count => allTasks.length === count, exported.allTasks.length);
  assert.deepEqual(await page.evaluate(() => JSON.parse(JSON.stringify(allTasks))), exported.allTasks);
  const beforeBadImport = await page.evaluate(() => JSON.stringify(allTasks));
  await page.locator('#importFile').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"allTasks":[null]}') });
  await page.waitForFunction(() => document.getElementById('importFile').value === '');
  assert.equal(await page.evaluate(() => JSON.stringify(allTasks)), beforeBadImport);
  console.log('PASS JSON download, full import round trip, malformed import preserves data');

  // Clear times retains tasks; routines add tasks without replacing the existing plan.
  const activeBefore = await page.evaluate(() => allTasks.filter(t => !t.completedAt).length);
  await page.locator('#schedulerTab').click();
  await page.locator('#clearBoardBtn').click();
  assert.equal(await page.evaluate(() => tasks.length), 0);
  assert.equal(await page.evaluate(() => allTasks.filter(t => !t.completedAt).length), activeBefore);
  await page.locator('#schedulerSettings > summary').click();
  await page.locator('#routineSelect').selectOption('old-routine');
  await page.locator('#loadRoutineBtn').click();
  assert.equal(await page.evaluate(() => allTasks.filter(t => !t.completedAt).length), activeBefore + 1);
  console.log('PASS clearing times retains tasks, routines append without data loss');

  await page.evaluate(() => {
    const backup = snapshot();
    const prior = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
    save();
    Storage.prototype.setItem = prior;
  });
  assert.match(await page.locator('#saveStatus').textContent(), /unavailable or full/);
  console.log('PASS unavailable storage degrades to export without crashing');

  // Keep only a few representative cards for readable visual checks.
  await page.locator('#taskListTab').click();
  await page.locator('#taskFilter').selectOption('day');
  await page.locator('#schedulerTab').click();
  await page.locator('#dayTasks').getByRole('button', { name: 'Add to timeline', exact: true }).first().click();
  await page.locator('#dayTasks').getByRole('button', { name: 'Add to timeline', exact: true }).first().click();
  await page.locator('#playPauseBtn').click();
  assert.equal(await page.evaluate(() => isRunning), true);
  assert.equal(await page.locator('#playModePauseBtn').isVisible(), true);
  await page.locator('#playModePauseBtn').click();
  assert.equal(await page.evaluate(() => isRunning), false);
  await page.reload();
  assert.ok(await page.evaluate(() => accumulatedElapsedMs > 0));
  console.log('PASS timer, focused play mode, pause and persisted elapsed');

  const continuity = await page.evaluate(() => {
    const prior = snapshot();
    applySnapshot({ tasks: [{ id: 'a', name: 'First', minutes: 10 }, { id: 'b', name: 'Next', minutes: 20 }], accumulatedElapsedMs: 180000 });
    isRunning = true; runStartedAtMs = Date.now();
    doneTask('a');
    const result = { running: isRunning, elapsed: getActiveElapsedMs(), current: getCurrentTaskInfo(getActiveElapsedMs()).task?.id };
    pauseForChange();
    applySnapshot(prior); save(); renderPlanner(); renderTaskList();
    return result;
  });
  assert.equal(continuity.running, true);
  assert.equal(continuity.current, 'b');
  assert.ok(continuity.elapsed < 5000);
  const fixedCompletion = await page.evaluate(() => {
    const prior = snapshot();
    applySnapshot({ allTasks: [
      { id: 'a', name: 'Fixed first', minutes: 15, scheduledDay: '2026-11-02', scheduledTime: '09:00' },
      { id: 'b', name: 'Fixed second', minutes: 15, scheduledDay: '2026-11-02', scheduledTime: '10:00' }
    ], selectedDay: '2026-11-02', days: { '2026-11-02': { startTime: '09:00', elapsedMs: 120000 } } });
    doneTask('a');
    const result = { time: tasks[0].scheduledTime, start: getTaskBounds(0).startMs, elapsed: accumulatedElapsedMs };
    applySnapshot(prior); save(); renderPlanner(); renderTaskList();
    return result;
  });
  assert.deepEqual(fixedCompletion, { time: '10:00', start: 3600000, elapsed: 120000 });
  console.log('PASS completion continues the floating timer and preserves fixed times');

  const crossDay = await page.evaluate(() => {
    const prior = snapshot();
    applySnapshot({ tasks: [{ id: 'floating', name: 'Other day queue', minutes: 1 }] });
    const targetDay = selectedDay;
    selectDay(addDays(targetDay, 1));
    openTaskEditor();
    const form = document.getElementById('taskEditor');
    form.elements.name.value = 'Explicit task on other day';
    form.elements.minutes.value = '10';
    form.elements.scheduledDay.value = targetDay;
    form.elements.scheduledTime.value = new Date().getHours() < 12 ? '23:00' : '00:00';
    saveTaskEditor({ preventDefault() {}, currentTarget: form });
    const group = allTasks.filter(t => t.onTimeline && t.scheduledDay === targetDay);
    const result = { count: group.length, allTimed: group.every(t => Boolean(t.scheduledTime)), errors: group.map(t => scheduleError(t)) };
    applySnapshot(JSON.parse(JSON.stringify(snapshot())));
    applySnapshot(prior); save(); renderPlanner(); renderTaskList();
    return result;
  });
  assert.deepEqual(crossDay, { count: 2, allTimed: true, errors: ['', ''] });
  const perDay = await page.evaluate(() => {
    const prior = snapshot();
    applySnapshot({ allTasks: [
      { id: 'a', name: 'Day A', minutes: 60, scheduledDay: '2026-11-02', scheduledTime: '09:00' },
      { id: 'b', name: 'Day B', minutes: 60, scheduledDay: '2026-11-03', scheduledTime: '09:00' }
    ], selectedDay: '2026-11-02', days: { '2026-11-02': { startTime: '09:00', elapsedMs: 120000 }, '2026-11-03': { startTime: '09:00', elapsedMs: 180000 } } });
    selectDay('2026-11-03');
    const second = accumulatedElapsedMs;
    selectDay('2026-11-02');
    const first = accumulatedElapsedMs;
    applySnapshot(prior); save(); renderPlanner(); renderTaskList();
    return { first, second };
  });
  assert.deepEqual(perDay, { first: 120000, second: 180000 });
  console.log('PASS editing a different day preserves queued tasks, each day retains its elapsed progress');
  fs.mkdirSync(path.resolve(__dirname, '../test-results'), { recursive: true });
  await page.screenshot({ path: path.resolve(__dirname, '../test-results/desktop.png'), fullPage: true });
  await page.locator('#newAvailableTaskBtn').click();
  await page.screenshot({ path: path.resolve(__dirname, '../test-results/editor.png'), fullPage: true });
  await page.locator('#cancelEditorBtn').click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile page must not overflow horizontally');
  await page.screenshot({ path: path.resolve(__dirname, '../test-results/mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('PASS desktop/mobile rendering and zero browser errors');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
