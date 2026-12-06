const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-10-29T10:23:35') });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../task_time_manager_v14.html')).href);
    const quickAdd = async (name, minutes = 15) => {
      await page.locator('#taskName').fill(name);
      await page.locator('#taskMinutes').fill(String(minutes));
      await page.locator('#taskForm button').click();
    };

    for (const tab of ['#taskListTab', '#schedulerTab', '#simpleTab']) {
      await page.locator(tab).click();
      assert.equal(await page.locator('#taskForm').isVisible(), true);
      assert.ok((await page.locator('#taskForm').boundingBox()).y < (await page.locator('.workspace-panel:visible').boundingBox()).y);
    }
    assert.equal(await page.locator('#schedulerPanel').isVisible(), false);
    assert.equal(await page.locator('#simplePanel #board').isVisible(), true);
    assert.equal(await page.locator('#availableTasks').isVisible(), false);
    assert.equal(await page.locator('#unscheduledPanel').isVisible(), false);
    assert.equal(await page.locator('#schedulerSettings').isVisible(), false);
    await quickAdd('First simple task', 20);
    assert.deepEqual(await page.evaluate(() => tasks.map(t => [t.name, t.scheduledTime])), [['First simple task', '10:23']]);
    await quickAdd('Second simple task', 10);
    assert.deepEqual(await page.evaluate(() => tasks.map(t => [t.name, t.scheduledTime])), [['First simple task', '10:23'], ['Second simple task', '10:43']]);
    await page.reload();
    assert.equal(await page.locator('#simplePanel #board').isVisible(), true);
    assert.equal(await page.locator('#taskList .task').count(), 2);
    assert.equal(await page.evaluate(() => allTasks.length), 0);
    await page.locator('#taskListTab').click();
    assert.equal(await page.locator('#currentTasks .planner-card').count(), 0);
    await page.locator('#schedulerTab').click();
    assert.equal(await page.locator('#taskList .task').count(), 0);
    await page.locator('#simpleTab').click();
    assert.equal(await page.locator('#taskList .task').count(), 2);
    console.log('PASS global quick add, Simple timeline-only layout, current-minute placement and immediate append, saved Simple tab');

    // Gaps stay intact: a new Simple task follows the last scheduled task, even if it could fit earlier.
    await page.evaluate(() => {
      const today = dateKey(new Date());
      applySnapshot({ version: 15, ui: { activeTab: 'simple' }, selectedDay: today,
        allTasks: [], simple: { date: today, state: { startTime: '09:00' }, tasks: [
          { id: 'early', name: 'Early task', minutes: 15, scheduledDay: today, scheduledTime: '09:00' },
          { id: 'late', name: 'Later task', minutes: 30, scheduledDay: today, scheduledTime: '12:00' }
        ] } });
      renderPlanner(); renderTaskList();
    });
    await quickAdd('Append after last', 5);
    assert.equal(await page.evaluate(() => simple.tasks.find(t => t.name === 'Append after last').scheduledTime), '12:30');
    await page.evaluate(() => {
      const today = dateKey(new Date());
      applySnapshot({ version: 15, ui: { activeTab: 'simple' }, selectedDay: today,
        days: { [today]: { startTime: '09:00' } }, allTasks: [
          { id: 'past', name: 'Past task', minutes: 15, scheduledDay: today, scheduledTime: '09:00' }
        ], simple: { date: today, state: { startTime: '09:00' }, tasks: [
          { id: 'simple-past', name: 'Simple past task', minutes: 15, scheduledTime: '09:00' }
        ] } });
      renderPlanner(); renderTaskList();
    });
    await quickAdd('Start now', 5);
    assert.equal(await page.evaluate(() => simple.tasks.find(t => t.name === 'Start now').scheduledTime), '10:23');
    console.log('PASS Simple appends after the last task without filling gaps and uses now if the schedule ended earlier');

    await page.locator('#taskListTab').click();
    await quickAdd('Unplanned task', 15);
    assert.equal(await page.locator('#unplannedTasks').getByRole('button', { name: 'Add to day', exact: true }).count(), 1);
    assert.equal(await page.evaluate(() => allTasks.find(t => t.name === 'Unplanned task').scheduledDay), null);
    await page.evaluate(() => assignDay(allTasks.find(t => t.id === 'past'), addDays(selectedDay, 1)));
    assert.equal(await page.locator('#plannedTasks [data-task-id="past"]').getByRole('button', { name: 'Move to day', exact: true }).count(), 1);
    await page.locator('#schedulerTab').click();
    await quickAdd('Scheduler backlog', 10);
    assert.equal(await page.evaluate(() => allTasks.find(t => t.name === 'Scheduler backlog').scheduledDay), null);
    await page.evaluate(() => {
      allTasks.push(normalizeTask({ id: 'saved-timed', name: 'Saved timeline task', minutes: 30,
        scheduledDay: selectedDay, scheduledTime: '11:00', onTimeline: true }));
      refreshTimeline(); save(); renderPlanner(); renderTaskList();
    });
    console.log('PASS Add to day / Move to day labels and normal quick-add behavior on the other tabs');

    await page.locator('#newAvailableTaskBtn').click();
    const editor = page.locator('#taskEditor');
    assert.equal(await editor.locator('[name=interval]').isDisabled(), true);
    await editor.locator('[name=frequency]').selectOption('weekly');
    await editor.locator('[name=interval]').fill('2');
    assert.equal(await page.locator('#repeatIntervalUnit').textContent(), 'weeks');
    assert.match(await page.locator('#repeatIntervalHint').textContent(), /every 2 weeks/);
    fs.mkdirSync(path.resolve(__dirname, '../test-results'), { recursive: true });
    await page.locator('#taskDialog').screenshot({ path: path.resolve(__dirname, '../test-results/repeat-interval.png') });
    await editor.locator('[name=frequency]').selectOption('monthly');
    assert.match(await page.locator('#repeatIntervalHint').textContent(), /every 2 months/);
    await page.locator('#cancelEditorBtn').click();
    console.log('PASS Repeat every is disabled when unused and explains the selected interval and units');

    await page.locator('#schedulerSettings > summary').click();
    await page.locator('.color-settings summary').click();
    assert.equal(await page.locator('#colorPreset option').count(), 9);
    for (const preset of ['daylight', 'slate', 'midnight', 'ocean', 'forest', 'lavender', 'sand', 'rose']) {
      await page.locator('#colorPreset').selectOption(preset);
      assert.equal(await page.evaluate(() => colorPreset), preset);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--task-border').trim()),
        await page.evaluate(() => colorSettings.taskBorder));
    }
    await page.locator('#colorPreset').selectOption('ocean');
    await page.locator('.color-settings').screenshot({ path: path.resolve(__dirname, '../test-results/color-presets.png') });
    await page.reload();
    assert.equal(await page.evaluate(() => colorPreset), 'ocean');
    assert.equal(await page.evaluate(() => theme), 'dark');
    await page.locator('#schedulerSettings > summary').click();
    await page.locator('.color-settings summary').click();
    await page.locator('[data-color-setting=taskBorder]').fill('#ff00aa');
    await page.locator('[data-color-setting=taskBorder]').dispatchEvent('input');
    assert.equal(await page.locator('#colorPreset').inputValue(), '');
    assert.equal(await page.locator('#taskList .task').first().evaluate(el => getComputedStyle(el).borderTopColor), 'rgb(255, 0, 170)');
    assert.equal(await page.locator('#availableTasks .planner-card').first().evaluate(el => getComputedStyle(el).borderTopColor), 'rgb(255, 0, 170)');
    await page.reload();
    assert.equal(await page.evaluate(() => colorSettings.taskBorder), '#ff00aa');
    const backup = await page.evaluate(() => JSON.parse(JSON.stringify(snapshot())));
    await page.evaluate(saved => { applySnapshot(saved); applyTheme(); renderPlanner(); renderTaskList(); }, backup);
    assert.equal(await page.evaluate(() => colorSettings.taskBorder), '#ff00aa');
    console.log('PASS all eight presets, independent task borders, custom overrides, storage and JSON round trips');

    await page.locator('#simpleTab').click();
    await page.locator('#playPauseBtn').click();
    assert.equal(await page.locator('#playModePauseBtn').isVisible(), true);
    assert.equal(await page.locator('#taskForm').isVisible(), true);
    await page.locator('#playModePauseBtn').click();
    await page.locator('#taskList .task .edit-btn').first().click();
    const simpleEditor = page.locator('#simpleTaskEditor');
    await simpleEditor.locator('[name=name]').fill('Renamed Simple task');
    await simpleEditor.getByRole('button', { name: 'Save task' }).click();
    assert.equal(await page.evaluate(() => allTasks.some(t => t.name === 'Renamed Simple task')), false);
    assert.equal(await page.locator('#simplePanel #board').isVisible(), true);
    console.log('PASS timer controls, quick add during playback and editing remain available in Simple');

    await page.evaluate(() => {
      const today = dateKey(new Date());
      applySnapshot({ version: 15, ui: { activeTab: 'simple' }, selectedDay: today,
        colorPreset: 'ocean', theme: 'dark', colorSettings: presetColors(colorPresets.ocean), allTasks: [],
        simple: { date: today, state: { startTime: '10:23' }, tasks: [
          { id: 'focus', name: 'Focus session', minutes: 20, priority: 'high', scheduledDay: today, scheduledTime: '10:23' },
          { id: 'notes', name: 'Review notes', minutes: 15, scheduledDay: today, scheduledTime: '10:43' }
        ] } });
      applyTheme(); save(); renderPlanner(); renderTaskList();
    });
    fs.mkdirSync(path.resolve(__dirname, '../test-results'), { recursive: true });
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/simple-tab.png'), fullPage: true });
    for (const tab of ['#taskListTab', '#schedulerTab', '#simpleTab']) {
      await page.locator(tab).click();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.locator('#taskForm').isVisible(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/simple-tab-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#schedulerTab').click();
    await page.locator('#schedulerTab').press('ArrowRight');
    assert.equal(await page.locator('#simpleTab').getAttribute('aria-selected'), 'true');
    await page.locator('#simpleTab').press('Home');
    assert.equal(await page.locator('#taskListTab').getAttribute('aria-selected'), 'true');
    await page.locator('#taskListTab').press('End');
    assert.equal(await page.locator('#simpleTab').getAttribute('aria-selected'), 'true');

    await page.clock.setSystemTime(new Date('2026-10-30T00:03:35'));
    await quickAdd('After midnight', 15);
    assert.equal(await page.evaluate(() => simple.date), '2026-10-30');
    assert.equal(await page.evaluate(() => simple.tasks.find(t => t.name === 'After midnight').scheduledTime), '00:03');
    assert.equal(await page.evaluate(() => simple.tasks.filter(t => t.scheduledDay === '2026-10-29').length), 0);
    assert.equal(await page.evaluate(() => allTasks.length), 0);
    await page.evaluate(() => {
      const today = dateKey(new Date());
      applySnapshot({ version: 15, ui: { activeTab: 'simple' }, selectedDay: today,
        allTasks: [], simple: { date: today, state: { startTime: '23:50' }, tasks: [
          { id: 'last', name: 'End of day', minutes: 10, scheduledDay: today, scheduledTime: '23:50' }
        ] } });
      renderPlanner(); renderTaskList();
    });
    await quickAdd('Cannot fit', 10);
    assert.equal(await page.evaluate(() => simple.tasks.length), 1);
    assert.equal(await page.locator('#taskName').inputValue(), 'Cannot fit');
    assert.match(await page.locator('.toast-area').textContent(), /does not fit today/);
    console.log('PASS Simple rolls over to today after midnight and preserves input when a task cannot fit');
    assert.deepEqual(errors, []);
    console.log('PASS all three tabs fit on mobile, keyboard navigation and zero browser errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
