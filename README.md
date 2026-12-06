# Task Time Manager

Open `task_time_manager_v14.html` in a modern browser. It remains a standalone app; no installation or server is needed. The filename is unchanged so existing browser storage remains accessible. The new storage format is version 15, and older saved tasks, routines, timer progress, and appearance settings migrate automatically.

## Planning tasks

- **Task List** separates Current Tasks into **Unplanned** at the top and **Planned** underneath. Planned includes every task assigned to a day, whether or not it has a time. Search, filters, and sorting apply to both lists. A list of days on the right accepts drag-and-drop planning; assigning or removing a day automatically moves the task between the two lists. **Hide days** expands the task list; **Show days** brings the panel back.
- **Scheduler** opens on today by default, with date navigation for other days. The day's timeline fills the main column. A narrower **Available tasks** panel on the right shows active tasks that are not already planned for the selected day. Search it, use **Add to day**, or drag a task into the day. Its day buttons also accept drops for other dates. **Hide tasks** expands the timeline. Each sidebar's visibility and the active tab are saved independently.
- **Simple** has an independent queue for today, with just its timeline and clock controls. It does not read saved tasks or Scheduler schedules, and Simple tasks never appear in Current Tasks, Planned, Available tasks, or the archive. Quick add places a Simple task at the current minute or immediately after the last Simple task, whichever is later; existing gaps are left alone. Editing, reordering, completing, deleting, or clearing Simple tasks only changes this queue. Its timer is independent of Scheduler, and switching between them pauses playback. Today's Simple queue survives a browser refresh but starts fresh on the next day.
- Tasks assigned to a day first go into **Unscheduled**, directly above that day's timeline. This includes tasks dropped from Available tasks onto the current day or timeline. **Schedule all** places every unscheduled task onto the timeline in its existing list order, snapped together after any existing tasks. If a fixed plan cannot fit before midnight, no tasks are changed. Individual tasks already in Unscheduled can still be dragged onto the timeline or added with **Add to timeline**.
- The quick add bar beside the tabs is visible in all three views. In Task List and Scheduler, it creates an Unplanned task. In Simple, it adds directly to today's timeline. Use **New task** in Task List or Scheduler for all fields.
- **Edit** sets priority, due date, occurs-on date, estimate, planned day, time, recurrence, and blockers. The due date is a deadline; the occurs-on date describes the occurrence; the planned day is when you intend to work on it. These are independent fields.
- Drag a task onto a day, use **Add to day** for an unplanned task or **Move to day** for a task assigned to another day, or set its planned day in Edit. Assigning a day leaves the task awaiting a time. Use the week buttons or date picker to reach any day. Double-click a day under **Plan by day** to open that date in the Scheduler tab; a single click selects it within Task List.
- Drag a task onto the timeline to insert it into the sequence. Drag any timeline card or its handle to reorder it: the insertion line shows the snapped position, tasks pack together without gaps, and following tasks cascade down. Drop below the last task to append directly to it. The first existing task's start remains the anchor. On an empty timeline, the initial drop time snaps to five minutes.
- **Add to timeline** appends a day's task and packs the sequence together. The original continuous timer stays floating when reordered. Setting a time fixes the day's clock labels. Exact times and intentional gaps can still be entered in Edit; the next timeline drag closes gaps again. Fixed plans that would run past midnight are rejected without changing any tasks. **Timeline starts** can expose earlier hours. **Start from now** returns the day's tasks to a continuous timer.
- Resize a timeline task to change its estimate. Remove its time with the × button. **Clear times** returns all timeline tasks to the day plan. **Unplan** moves a task back to the Unplanned list.
- Check off resolved blockers in the task list. Search covers names and blocker text; filters include unscheduled, selected day, overdue, and blocked tasks.

## Completion and recurring work

**Complete** or the timeline's ✓ button archives a task. The archive retains its fields, original planning information, and completion timestamp. **Restore** returns it to Current Tasks, retaining the planned day and leaving the time open for replanning. Timer expiry gives an alert; completion remains an explicit action.

Tasks can repeat every N days, weeks, months, or years. Completing one creates its next occurrence, with unresolved blockers and no assigned time. Its occurs-on date advances from the previous occurrence; the due date and planned day move by the same number of days. If no occurs-on date exists, recurrence uses the planned day, then today's date. Monthly and yearly recurrence preserve the original day of the month, using the last available day in shorter months. Re-completing a restored occurrence reuses its existing successor.

In the task dialog, **Repeat every** is the number of units between occurrences: Weekly with 2 means every two weeks; Monthly with 3 means every three months. The dialog displays the unit and a plain-language description, and disables the interval when the task does not repeat.

The clock, play/pause mode, scale slider, routines, alerts, appearance settings, and supported picture-in-picture window remain available. Routines and appearance controls are under **Routines & customization**, below the Scheduler timeline. Each day's timer progress is stored separately. Switching days pauses playback, and reopening or importing starts paused. Loading a routine adds its tasks to the selected day's Unscheduled section.

Customize includes eight **Color set** presets: Daylight, Slate, Midnight, Ocean, Forest, Lavender, Sand, and Rose. Each applies matching backgrounds, text, borders, buttons, and progress colors and selects the appropriate light/dark mode. **Task Border** changes task-card outlines separately from general panel borders. Editing an individual color switches the dropdown to Custom; colors and the selected preset are included in browser storage and JSON backups. Reset colors returns to the current theme's defaults.

## Saving and backups

Changes automatically save to local storage in the current browser. Keep using the same browser profile and file location to access that storage. The save status reports when browser storage is blocked or full; the app continues to work and can still export.

**Export JSON** downloads all active and archived tasks, blocker states, recurrence links, day/time assignments, per-day timeline origins and elapsed progress, routines, selected day, and appearance/alert settings. Today's Simple queue and its timer are stored in a separate `simple` section; importing an older day's Simple queue leaves today's Simple empty. **Import JSON** restores that snapshot, replacing the current data after confirmation when tasks exist. Invalid backups leave the existing data intact. Older app snapshots containing a `tasks` array can also be imported. JSON export is the portable backup for moving between browsers or computers.

## Verification

The browser regression suite uses Node.js, Playwright, and an installed Chrome browser:

```powershell
# If Playwright is not already on Node's module path, set NODE_PATH to its node_modules directory.
node tests/task_manager.cjs
node tests/timeline_drag.cjs
node tests/workspace_tabs.cjs
node tests/simple_and_colors.cjs
node tests/simple_isolation.cjs
```

The suites cover migration, task editing, drag/drop, snapping and cascading, timer gaps and completion continuity, blocker persistence, recurring tasks, archive/restore, JSON download/import, storage failures, routine loading, and desktop/mobile layouts. Drag tests include native Chrome drag gestures, upward/downward insertion, unequal task durations, storage round trips, and rollback when a cascade would run past midnight. Workspace checks cover both tabs, independent sidebar preferences, day assignment into Unscheduled, bulk scheduling, and keyboard navigation. Screenshots are written to `test-results/`.
