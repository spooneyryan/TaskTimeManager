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
    await page.goto(pathToFileURL(path.resolve(__dirname, '../task_time_manager_v14.html')).href);
    assert.equal(await page.locator('#schedulerPanel').isVisible(), true);
    assert.equal(await page.locator('#taskListPanel').isVisible(), false);
    assert.equal(await page.locator('#schedulerDay').inputValue(), await page.evaluate(() => dateKey(new Date())));
    const duplicates = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
      return ids.filter((id, i) => ids.indexOf(id) !== i);
    });
    assert.deepEqual(duplicates, []);
    console.log('PASS Scheduler opens on today with accessible tabs and unique element IDs');

    await page.evaluate(() => {
      const today = dateKey(new Date());
      applySnapshot({ version: 15, selectedDay: today, days: { [today]: { startTime: '09:00' } }, allTasks: [
        { id: 'timed', name: 'Morning focus', minutes: 30, scheduledDay: today, scheduledTime: '09:00', priority: 'high' },
        { id: 'pending', name: 'Review notes', minutes: 10, scheduledDay: today },
        { id: 'backlog', name: 'Prepare proposal', minutes: 20, priority: 'urgent', dueDate: addDays(today, 2), blockers: ['Need feedback'] },
        { id: 'other', name: 'Research options', minutes: 15, scheduledDay: addDays(today, 1) },
        { id: 'later', name: 'Plan next month', minutes: 30, priority: 'low' },
        { id: 'archived', name: 'Already done', minutes: 5, completedAt: new Date().toISOString() }
      ] });
      save(); renderPlanner(); renderTaskList();
    });
    assert.equal(await page.locator('#availableTasks .planner-card').count(), 3);
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 1);
    const main = await page.locator('#schedulerLayout > .workspace-main').boundingBox();
    const side = await page.locator('#schedulerTaskSidebar').boundingBox();
    assert.ok(side.x >= main.x + main.width);
    assert.ok(side.width < main.width / 2);
    assert.ok((await page.locator('#unscheduledPanel').boundingBox()).y < (await page.locator('#board').boundingBox()).y);
    console.log('PASS timeline occupies the main column with Unscheduled above and a narrow task sidebar');

    await page.locator('#toggleAvailableTasksBtn').click();
    assert.equal(await page.locator('#schedulerTaskSidebar').isVisible(), false);
    assert.ok((await page.locator('#schedulerLayout > .workspace-main').boundingBox()).width > main.width);
    await page.reload();
    assert.equal(await page.locator('#schedulerTaskSidebar').isVisible(), false);
    await page.locator('#toggleAvailableTasksBtn').click();
    await page.locator('#taskListTab').click();
    assert.equal(await page.locator('#taskListPanel').isVisible(), true);
    assert.equal(await page.locator('#schedulerPanel').isVisible(), false);
    assert.equal(await page.locator('#currentTasks .planner-card').count(), 5);
    assert.equal(await page.locator('#unplannedTasks .planner-card').count(), 2);
    assert.equal(await page.locator('#plannedTasks .planner-card').count(), 3);
    assert.equal(await page.locator('#plannedTasks [data-task-id="timed"]').count(), 1);
    assert.equal(await page.locator('#plannedTasks [data-task-id="pending"]').count(), 1);
    assert.ok((await page.locator('#plannedTasksSection').boundingBox()).y > (await page.locator('#unplannedTasksSection').boundingBox()).y);
    await page.locator('#taskSearch').fill('proposal');
    assert.equal(await page.locator('#unplannedTasks .planner-card').count(), 1);
    assert.equal(await page.locator('#plannedTasks .planner-card').count(), 0);
    await page.locator('#taskSearch').fill('notes');
    assert.equal(await page.locator('#unplannedTasks .planner-card').count(), 0);
    assert.equal(await page.locator('#plannedTasks .planner-card').count(), 1);
    await page.locator('#taskSearch').fill('');
    await page.locator('#taskFilter').selectOption('day');
    assert.equal(await page.locator('#unplannedTasks .planner-card').count(), 0);
    assert.equal(await page.locator('#plannedTasks .planner-card').count(), 2);
    await page.locator('#taskFilter').selectOption('all');
    await page.locator('#plannedTasks [data-task-id="other"]').getByRole('button', { name: 'Unplan', exact: true }).click();
    assert.equal(await page.locator('#unplannedTasks [data-task-id="other"]').count(), 1);
    await page.locator('#unplannedTasks [data-task-id="other"]').dragTo(page.locator('#daysStrip [data-day]').nth(1));
    assert.equal(await page.locator('#plannedTasks [data-task-id="other"]').count(), 1);
    await page.locator('#archiveToggleBtn').click();
    assert.equal(await page.locator('#unplannedTasksSection').isVisible(), false);
    assert.equal(await page.locator('#plannedTasksSection').isVisible(), false);
    assert.equal(await page.locator('#archivedTasks .planner-card').count(), 1);
    await page.locator('#archiveToggleBtn').click();
    fs.mkdirSync(path.resolve(__dirname, '../test-results'), { recursive: true });
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/task-groups.png'), fullPage: true });
    console.log('PASS Unplanned above Planned, both day states included, search/filter and day changes update groups, archive remains separate');
    const list = await page.locator('#taskListLayout > .workspace-main').boundingBox();
    assert.ok((await page.locator('#taskDaysSidebar').boundingBox()).x >= list.x + list.width);
    await page.locator('#toggleTaskDaysBtn').click();
    await page.reload();
    assert.equal(await page.locator('#taskListPanel').isVisible(), true);
    assert.equal(await page.locator('#unplannedTasks .planner-card').count(), 2);
    assert.equal(await page.locator('#plannedTasks .planner-card').count(), 3);
    assert.equal(await page.locator('#taskDaysSidebar').isVisible(), false);
    await page.locator('#toggleTaskDaysBtn').click();
    console.log('PASS both sidebars hide independently, expand the main area, and persist across reloads');

    const targetDay = await page.locator('#daysStrip [data-day]').nth(1).getAttribute('data-day');
    await page.locator('#daysStrip [data-day]').nth(1).dblclick();
    assert.equal(await page.locator('#schedulerPanel').isVisible(), true);
    assert.equal(await page.locator('#schedulerDay').inputValue(), targetDay);
    assert.equal(await page.locator('#dayTasks [data-task-id="other"]').count(), 1);
    await page.reload();
    assert.equal(await page.locator('#schedulerPanel').isVisible(), true);
    assert.equal(await page.locator('#schedulerDay').inputValue(), targetDay);
    await page.locator('#taskListTab').click();
    await page.locator(`#daysStrip [data-day="${targetDay}"]`).click();
    assert.equal(await page.locator('#taskListPanel').isVisible(), true, 'A single click must stay in Task List');
    await page.locator(`#daysStrip [data-day="${targetDay}"]`).dblclick();
    assert.equal(await page.locator('#schedulerPanel').isVisible(), true);
    assert.equal(await page.locator('#schedulerDay').inputValue(), targetDay);
    await page.locator('#schedulerTodayBtn').click();
    await page.locator('#taskListTab').click();
    console.log('PASS native double-click opens the chosen day in Scheduler, persists it, and preserves single-click selection');

    await page.locator('#currentTasks [data-task-id="later"]').dragTo(page.locator('#daysStrip [data-day]').nth(2));
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'later').scheduledDay), await page.evaluate(() => addDays(selectedDay, 2)));
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'later').onTimeline), false);
    assert.equal(await page.locator('#unplannedTasks [data-task-id="later"]').count(), 0);
    assert.equal(await page.locator('#plannedTasks [data-task-id="later"]').count(), 1);
    await page.locator('#schedulerTab').click();
    await page.locator('#availableTasks [data-task-id="backlog"]').getByRole('button', { name: 'Add to day' }).click();
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 2);
    assert.equal(await page.locator('#taskList .task').count(), 1);
    assert.equal(await page.locator('#availableTasks [data-task-id="backlog"]').count(), 0);
    console.log('PASS Task List day drops and Scheduler Add to day put tasks in Unscheduled');

    await page.locator('#availableTasks [data-task-id="other"]').dragTo(page.locator('#unscheduledPanel'), { targetPosition: { x: 20, y: 20 } });
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 3);
    assert.equal(await page.locator('#taskList .task').count(), 1);
    await page.locator('#availableTasks [data-task-id="later"]').dragTo(page.locator('#board'), { targetPosition: { x: 130, y: 20 } });
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 4);
    assert.equal(await page.locator('#taskList .task').count(), 1);
    console.log('PASS native drops into this day, including the timeline from the sidebar, go to Unscheduled first');

    await page.locator('#scheduleAllBtn').click();
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 0);
    assert.equal(await page.locator('#taskList .task').count(), 5);
    assert.equal(await page.locator('#scheduleAllBtn').isDisabled(), true);
    assert.equal(await page.evaluate(() => tasks.every((task, i) => i === 0 || getTaskBounds(i).startMs === getTaskBounds(i - 1).endMs)), true);
    await page.reload();
    assert.equal(await page.locator('#taskList .task').count(), 5);
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 0);
    console.log('PASS Schedule all packs every pending task onto the timeline and saves the result');

    await page.evaluate(() => {
      assignDay(allTasks.find(t => t.id === 'later'), addDays(selectedDay, 1));
    });
    await page.locator('#availableTasks [data-task-id="later"]').dragTo(page.locator('#schedulerDaysStrip [data-day]').nth(2));
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'later').scheduledDay), await page.evaluate(() => addDays(selectedDay, 2)));
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'later').onTimeline), false);
    console.log('PASS Scheduler sidebar can plan tasks for another day');

    await page.locator('#schedulerNextDayBtn').click();
    await page.locator('#schedulerTodayBtn').click();
    assert.equal(await page.locator('#schedulerDay').inputValue(), await page.evaluate(() => dateKey(new Date())));
    await page.locator('#taskListTab').click();
    await page.locator('#taskListTab').press('ArrowRight');
    assert.equal(await page.locator('#schedulerTab').getAttribute('aria-selected'), 'true');
    console.log('PASS day navigation, Today, and keyboard tab navigation');

    fs.mkdirSync(path.resolve(__dirname, '../test-results'), { recursive: true });
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/scheduler-tabs.png'), fullPage: true });
    await page.locator('#taskListTab').click();
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/task-list-tabs.png'), fullPage: true });
    for (const tab of ['#taskListTab', '#schedulerTab']) {
      await page.locator(tab).click();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} must fit the mobile viewport`);
    }
    await page.screenshot({ path: path.resolve(__dirname, '../test-results/scheduler-tabs-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await page.evaluate(() => {
      applySnapshot({ version: 15, selectedDay: '2026-11-02', days: { '2026-11-02': { startTime: '23:00' } }, allTasks: [
        { id: 'a', name: 'Late task', minutes: 40, scheduledDay: '2026-11-02', scheduledTime: '23:00' },
        { id: 'b', name: 'Too long', minutes: 30, scheduledDay: '2026-11-02' },
        { id: 'c', name: 'Another pending', minutes: 5, scheduledDay: '2026-11-02' }
      ] });
      save(); renderPlanner(); renderTaskList();
    });
    const before = await page.evaluate(() => JSON.stringify(allTasks));
    await page.locator('#scheduleAllBtn').click();
    assert.equal(await page.evaluate(() => JSON.stringify(allTasks)), before);
    assert.equal(await page.locator('#dayTasks .planner-card').count(), 2);
    assert.match(await page.locator('.toast-area').textContent(), /midnight/);
    console.log('PASS bulk scheduling is atomic when tasks cannot fit before midnight');
    assert.deepEqual(errors, []);
    console.log('PASS desktop/mobile layouts and zero browser errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
