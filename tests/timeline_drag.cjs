const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, '../task_time_manager_v14.html')).href);
    const seed = async (fixed = true) => page.evaluate(fixed => {
      applySnapshot({ version: 15, selectedDay: '2026-11-02', days: { '2026-11-02': { startTime: fixed ? '09:00' : null, elapsedMs: 0 } }, allTasks: [
        { id: 'a', name: 'Task A', minutes: 20, order: 0, scheduledDay: '2026-11-02', onTimeline: true, scheduledTime: fixed ? '09:00' : null },
        { id: 'b', name: 'Task B', minutes: 10, order: 1, scheduledDay: '2026-11-02', onTimeline: true, scheduledTime: fixed ? '10:00' : null },
        { id: 'c', name: 'Task C', minutes: 30, order: 2, scheduledDay: '2026-11-02', onTimeline: true, scheduledTime: fixed ? '11:00' : null },
        { id: 'new', name: 'New task', minutes: 15, scheduledDay: '2026-11-02' },
        { id: 'other', name: 'Other day', minutes: 10, scheduledDay: '2026-11-03', scheduledTime: '12:00' },
        { id: 'archived', name: 'Archived', minutes: 10, scheduledDay: '2026-11-02', scheduledTime: '16:00', completedAt: '2026-10-22T12:00:00Z' }
      ] });
      save(); renderPlanner(); renderTaskList();
    }, fixed);
    const schedule = () => page.evaluate(() => tasks.map(t => [t.id, t.scheduledTime]));
    const drag = async (id, offsetMinutes, preview = false) => page.evaluate(({ id, offsetMinutes, preview }) => {
      const source = document.querySelector(`#taskList [data-id="${id}"]`) || document.querySelector(`#dayTasks [data-task-id="${id}"]`);
      const dataTransfer = new DataTransfer();
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
      const clientY = board.getBoundingClientRect().top + offsetMinutes * pxPerMinute;
      board.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer, clientY }));
      const hint = document.getElementById('timelineDropHint');
      const result = { top: parseFloat(hint.style.top), text: hint.textContent };
      if (!preview) board.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer, clientY }));
      document.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
      return result;
    }, { id, offsetMinutes, preview });

    await seed();
    const hint = await drag('c', 0, true);
    assert.equal(hint.top, 0);
    assert.match(hint.text, /09:00/);
    assert.deepEqual(await schedule(), [['a', '09:00'], ['b', '10:00'], ['c', '11:00']], 'Preview must not mutate the schedule');
    await drag('c', 0);
    assert.deepEqual(await schedule(), [['c', '09:00'], ['a', '09:30'], ['b', '09:50']]);
    console.log('PASS drag upward inserts at the front and closes gaps for unequal durations');

    await seed();
    await drag('a', 140);
    assert.deepEqual(await schedule(), [['b', '09:00'], ['c', '09:10'], ['a', '09:40']]);
    await drag('b', 35);
    assert.deepEqual(await schedule(), [['c', '09:00'], ['b', '09:30'], ['a', '09:40']]);
    console.log('PASS drag downward and into the middle reorders and cascades tasks');

    await seed();
    const insertHint = await drag('new', 57);
    assert.equal(insertHint.top, 20 * 8);
    assert.match(insertHint.text, /09:20/);
    assert.deepEqual(await schedule(), [['a', '09:00'], ['new', '09:20'], ['b', '09:35'], ['c', '09:45']]);
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'other').scheduledTime), '12:00');
    assert.equal(await page.evaluate(() => allTasks.find(t => t.id === 'archived').scheduledTime), '16:00');
    await page.reload();
    assert.deepEqual(await schedule(), [['a', '09:00'], ['new', '09:20'], ['b', '09:35'], ['c', '09:45']]);
    await page.evaluate(() => applySnapshot(JSON.parse(JSON.stringify(snapshot()))));
    assert.deepEqual(await schedule(), [['a', '09:00'], ['new', '09:20'], ['b', '09:35'], ['c', '09:45']]);
    console.log('PASS insertion preview matches drop, cascades persist, other days and archives stay intact');

    await seed();
    await drag('new', 300);
    assert.deepEqual(await schedule(), [['a', '09:00'], ['b', '09:20'], ['c', '09:30'], ['new', '10:00']]);
    console.log('PASS dropping into empty space appends directly to the preceding task');

    await seed(false);
    await drag('c', 0);
    assert.deepEqual(await schedule(), [['c', null], ['a', null], ['b', null]]);
    assert.equal(await page.evaluate(() => dayState().startTime), null);
    await page.reload();
    assert.deepEqual(await schedule(), [['c', null], ['a', null], ['b', null]]);
    console.log('PASS floating timeline stays floating and saves its new order');

    await page.evaluate(() => {
      applySnapshot({ version: 15, selectedDay: '2026-11-02', days: { '2026-11-02': { startTime: '23:00' } }, allTasks: [
        { id: 'a', name: 'Late task', minutes: 40, scheduledDay: '2026-11-02', scheduledTime: '23:00' },
        { id: 'new', name: 'Cannot fit', minutes: 30, scheduledDay: '2026-11-02' }
      ] });
      save(); renderPlanner(); renderTaskList();
    });
    const before = await page.evaluate(() => JSON.stringify(snapshot().allTasks));
    await drag('new', 0);
    assert.equal(await page.evaluate(() => JSON.stringify(snapshot().allTasks)), before);
    assert.match(await page.locator('.toast-area').textContent(), /midnight/);
    console.log('PASS a cascade past midnight preserves every task and its original day');

    // Exercise the actual browser drag gesture as well as precise boundary events.
    await seed();
    await page.locator('#scaleSlider').fill('2');
    await page.locator('#scaleSlider').dispatchEvent('input');
    const first = page.locator('#taskList [data-id="a"]');
    await page.locator('#taskList [data-id="c"] .handle').dragTo(first, { targetPosition: { x: 100, y: 2 } });
    assert.deepEqual(await schedule(), [['c', '09:00'], ['a', '09:30'], ['b', '09:50']]);
    assert.equal(await page.locator('#timelineDropHint').isVisible(), false);
    assert.equal(await page.locator('.dragging-task').count(), 0);
    console.log('PASS native Chrome drag gesture and drag cleanup');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
