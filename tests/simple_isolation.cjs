const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.clock.install({ time: new Date('2026-10-29T10:23:35') });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../task_time_manager_v14.html')).href);
    await page.evaluate(() => {
      applySnapshot({ version: 15, selectedDay: '2026-11-05', allTasks: [
        { id: 'saved-today', name: 'Saved today', minutes: 60, scheduledDay: '2026-10-29', scheduledTime: '10:23' },
        { id: 'saved-future', name: 'Saved future', minutes: 30, scheduledDay: '2026-11-05', scheduledTime: '09:00' },
        { id: 'backlog', name: 'Saved backlog', minutes: 10 }
      ], days: {
        '2026-10-29': { startTime: '10:23', elapsedMs: 180000 },
        '2026-11-05': { startTime: '09:00', elapsedMs: 120000 }
      } });
      save(); renderPlanner(); renderTaskList();
    });
    const savedData = () => page.evaluate(() => JSON.stringify({ allTasks, days, selectedDay, routines }));
    const savedBefore = await savedData();
    const add = async (name, minutes = 20) => {
      await page.locator('#taskName').fill(name);
      await page.locator('#taskMinutes').fill(String(minutes));
      await page.locator('#taskForm button').click();
    };

    await page.locator('#simpleTab').click();
    assert.equal(await page.locator('#taskList .task').count(), 0);
    assert.equal(await page.evaluate(() => timelineDay()), '2026-10-29');
    await add('Simple first', 20);
    await add('Simple second', 30);
    assert.deepEqual(await page.evaluate(() => tasks.map(t => [t.name, t.scheduledTime])), [['Simple first', '10:23'], ['Simple second', '10:43']]);
    assert.equal(await savedData(), savedBefore);
    await page.reload();
    assert.equal(await page.locator('#simplePanel #board').isVisible(), true);
    assert.equal(await page.locator('#taskList .task').count(), 2);
    assert.equal(await savedData(), savedBefore);
    console.log('PASS Simple ignores saved schedules, uses today, preserves the selected Scheduler date, and reloads its own queue');

    await page.locator('#taskList .task .edit-btn').first().click();
    const editor = page.locator('#simpleTaskEditor');
    assert.equal(await editor.locator('input[type=date]').count(), 0);
    assert.equal(await editor.locator('[name=frequency]').count(), 0);
    await editor.locator('[name=name]').fill('Simple renamed');
    await editor.locator('[name=minutes]').fill('15');
    await editor.getByRole('button', { name: 'Save task' }).click();
    assert.equal(await page.locator('#simpleTaskDialog').isVisible(), false);
    assert.equal(await savedData(), savedBefore);
    const second = page.locator('#taskList .task').nth(1);
    await second.locator('.handle').dragTo(page.locator('#taskList .task').first(), { targetPosition: { x: 100, y: 2 } });
    assert.deepEqual(await page.evaluate(() => tasks.map(t => [t.name, t.scheduledTime])), [['Simple second', '10:23'], ['Simple renamed', '10:53']]);
    assert.equal(await savedData(), savedBefore);
    console.log('PASS Simple edit and native drag reorder touch only Simple tasks and cannot assign another date');

    await page.evaluate(() => { accumulatedElapsedMs = 60000; save(); });
    await page.locator('#schedulerTab').click();
    assert.equal(await page.evaluate(() => selectedDay), '2026-11-05');
    assert.equal(await page.evaluate(() => accumulatedElapsedMs), 120000);
    assert.deepEqual(await page.evaluate(() => tasks.map(t => t.id)), ['saved-future']);
    await page.locator('#taskListTab').click();
    assert.equal(await page.locator('#currentTasks .planner-card').count(), 3);
    await page.locator('#archiveToggleBtn').click();
    assert.equal(await page.locator('#archivedTasks .planner-card').count(), 0);
    await page.locator('#archiveToggleBtn').click();
    await page.locator('#simpleTab').click();
    assert.equal(await page.evaluate(() => accumulatedElapsedMs), 60000);
    await page.locator('#taskList .done-btn').first().click();
    assert.equal(await page.locator('#taskList .task').count(), 1);
    assert.equal(await savedData(), savedBefore);
    await page.locator('#taskList .delete-btn').first().click();
    assert.equal(await page.locator('#taskList .task').count(), 0);
    await add('Clear this', 10);
    await page.locator('#clearBoardBtn').click();
    assert.equal(await page.evaluate(() => simple.tasks.length), 0);
    assert.equal(await savedData(), savedBefore);
    console.log('PASS independent timers, completion without archive leakage, deletion and clearing preserve all saved task data');

    await add('Backup Simple task', 15);
    const backup = await page.evaluate(() => { rememberDay(); return JSON.parse(JSON.stringify(snapshot())); });
    assert.equal(backup.allTasks.length, 3);
    assert.equal(backup.simple.tasks.length, 1);
    await page.evaluate(saved => { applySnapshot(saved); renderPlanner(); renderTaskList(); }, backup);
    assert.equal(await page.locator('#taskList .task').count(), 1);
    assert.equal(await savedData(), savedBefore);
    const badBackup = JSON.parse(JSON.stringify(backup));
    badBackup.simple.tasks = [null];
    assert.equal(await page.evaluate(saved => {
      try { applySnapshot(saved); return false; } catch { return true; }
    }, badBackup), true);
    assert.equal(await page.locator('#taskList .task').count(), 1);
    assert.equal(await savedData(), savedBefore);
    console.log('PASS JSON keeps Simple separate and rejects invalid Simple data without changing saved tasks');

    await add('Floating next', 10);
    await page.locator('#floatingTimeBtn').click();
    await page.evaluate(() => { accumulatedElapsedMs = 180000; save(); });
    await page.locator('#taskList .done-btn').first().click();
    assert.equal(await page.evaluate(() => accumulatedElapsedMs), 0);
    assert.equal(await page.evaluate(() => tasks[0].name), 'Floating next');
    assert.equal(await savedData(), savedBefore);
    console.log('PASS completing a floating Simple task advances to the next without changing Scheduler progress');

    await page.clock.setSystemTime(new Date('2026-10-30T00:03:35'));
    await page.evaluate(() => updateTimeVisuals());
    assert.equal(await page.evaluate(() => simple.date), '2026-10-30');
    assert.equal(await page.locator('#taskList .task').count(), 0);
    assert.equal(await savedData(), savedBefore);
    await add('New day Simple', 10);
    assert.equal(await page.evaluate(() => simple.tasks[0].scheduledTime), '00:03');
    await page.evaluate(saved => { applySnapshot(saved); renderPlanner(); renderTaskList(); }, backup);
    assert.equal(await page.evaluate(() => simple.tasks.length), 0, 'Yesterday’s Simple backup must not populate today');
    assert.equal(await savedData(), savedBefore);
    await page.locator('#taskListTab').click();
    assert.equal(await page.locator('#currentTasks .planner-card').count(), 3);
    assert.deepEqual(errors, []);
    console.log('PASS midnight starts a fresh Simple queue and stale Simple backups never reappear in today or Task List');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
