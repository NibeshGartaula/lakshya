import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryAdapter } from "../js/core/storage.js";
import {
  addCustomTodo,
  computeDayCompletion,
  computeRecentCompletionSeries,
  createTodoExportPayload,
  deleteTodoTags,
  importTodoPayload,
  importTodosFromJson,
  listExistingTodoTags,
  moveMissedTasksToToday,
  toggleTodoDone,
  validateTodoImportPayload,
} from "../js/features/todos.js";

function makeSampleRoadmap(name = "AI/ML Roadmap, Months 1-3", startDate = "2027-01-01", idOverride = undefined) {
  return {
    app: "lakshya-todo",
    schemaVersion: 1,
    source: {
      ...(idOverride ? { id: idOverride } : {}),
      name,
      kind: "roadmap",
      startDate,
    },
    items: [
      {
        ...(idOverride ? { id: "fake-id-1" } : {}),
        date: "2027-01-01",
        title: "Set up virtual environment",
        note: "Install one package",
        minutes: 35,
      },
      {
        date: "2027-01-02",
        title: "Practice Python lists",
        note: "Write 5 short exercises",
        minutes: 30,
      },
    ],
  };
}

test("validateTodoImportPayload rejects bad JSON shape, wrong app, and wrong schemaVersion", async () => {
  const store = createMemoryAdapter();

  const badJson = await importTodosFromJson("{not valid json", { storage: store });
  assert.equal(badJson.ok, false);

  assert.equal(validateTodoImportPayload({ app: "other-app", schemaVersion: 1, source: {}, items: [] }).valid, false);
  assert.equal(validateTodoImportPayload({ app: "lakshya-todo", schemaVersion: 2, source: {}, items: [] }).valid, false);
  assert.equal(
    validateTodoImportPayload({
      app: "lakshya-todo",
      schemaVersion: 1,
      source: { name: "Test", kind: "roadmap", startDate: "2027-01-01" },
      items: [{ date: "2027-02-31", title: "Bad date", note: "", minutes: 30 }],
    }).valid,
    false
  );

  // Storage must remain untouched after invalid imports
  assert.equal((await store.getAll("todoSources")).length, 0);
  assert.equal((await store.getAll("todoItems")).length, 0);
});

test("merging two imported sources and a custom task preserves all three and ignores file IDs", async () => {
  const store = createMemoryAdapter();
  await addCustomTodo({ date: "2027-01-01", title: "Go to friend's home", minutes: 60 }, store);

  const res1 = await importTodoPayload(makeSampleRoadmap("AI/ML Roadmap", "2027-01-01", "file-src-1"), {
    storage: store,
  });
  assert.equal(res1.ok, true);
  assert.notEqual(res1.source.id, "file-src-1");
  assert.ok(res1.source.id.startsWith("src_"));

  const res2 = await importTodoPayload(
    {
      app: "lakshya-todo",
      schemaVersion: 1,
      source: { name: "College Calendar", kind: "calendar", startDate: "2027-01-01" },
      items: [{ id: "file-item-99", date: "2027-01-01", title: "Attend orientation", note: "", minutes: 40 }],
    },
    { storage: store }
  );
  assert.equal(res2.ok, true);

  const sources = await store.getAll("todoSources");
  const items = await store.getAll("todoItems");
  assert.equal(sources.length, 2);
  assert.equal(items.length, 4); // 1 custom + 2 AI/ML + 1 College
  assert.ok(items.every((it) => it.id.startsWith("todo_")));
});

test("re-importing same plan asks first and replaceExisting only replaces that source", async () => {
  const store = createMemoryAdapter();
  const custom = await addCustomTodo({ date: "2027-01-01", title: "Custom task", minutes: 20 }, store);

  const planA = makeSampleRoadmap("Plan A", "2027-01-01");
  const planB = makeSampleRoadmap("Plan B", "2027-01-01");
  await importTodoPayload(planA, { storage: store });
  await importTodoPayload(planB, { storage: store });

  const dup = await importTodoPayload(planA, { storage: store });
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);

  const updatedPlanA = {
    ...planA,
    items: [{ date: "2027-01-01", title: "Updated Plan A task", note: "", minutes: 35 }],
  };
  const replaced = await importTodoPayload(updatedPlanA, { storage: store, replaceExisting: true });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.replaced, true);

  const sources = await store.getAll("todoSources");
  const items = await store.getAll("todoItems");
  assert.equal(sources.length, 2);
  assert.equal(items.length, 4); // 1 custom + 1 updated Plan A + 2 Plan B
  assert.ok(items.some((it) => it.id === custom.id));
  assert.ok(items.some((it) => it.title === "Updated Plan A task"));
  assert.equal(items.filter((it) => it.sourceId === sources.find((s) => s.name === "Plan B").id).length, 2);
});

test("moveMissedTasksToToday moves only ticked undone tasks, preserves originalDate, and keeps past history honest", async () => {
  const store = createMemoryAdapter();
  const t1 = await addCustomTodo({ date: "2026-12-24", title: "Missed 1", minutes: 30 }, store);
  const t2 = await addCustomTodo({ date: "2026-12-24", title: "Missed 2", minutes: 30 }, store);
  const t3 = await addCustomTodo({ date: "2026-12-24", title: "Done yesterday", minutes: 30 }, store);
  await toggleTodoDone(t3.id, true, store);

  // Move only t1 to today (2026-12-25)
  const moved = await moveMissedTasksToToday([t1.id], "2026-12-25", store);
  assert.equal(moved.length, 1);

  const after1 = await store.get("todoItems", t1.id);
  const after2 = await store.get("todoItems", t2.id);
  assert.equal(after1.date, "2026-12-25");
  assert.equal(after1.movedFrom, "2026-12-24");
  assert.equal(after1.originalDate, "2026-12-24");
  assert.equal(after2.date, "2026-12-24");
  assert.equal(after2.movedFrom, null);

  // Mark moved task done today; yesterday's completion rate uses originalDate so it stays 1/3 (33%)
  await toggleTodoDone(t1.id, true, store);
  const allItems = await store.getAll("todoItems");
  const yestStats = computeDayCompletion(allItems, "2026-12-24", { useOriginalDate: true });
  assert.equal(yestStats.total, 3);
  assert.equal(yestStats.done, 1);
  assert.equal(yestStats.pct, 33);

  const series = computeRecentCompletionSeries(allItems, "2026-12-25", 14);
  assert.equal(series.length, 14);
  assert.equal(series[13].dateIso, "2026-12-25");
  assert.equal(series[13].pct, 100);
});

test("export payload includes done state and re-imports cleanly", async () => {
  const store1 = createMemoryAdapter();
  await importTodoPayload(makeSampleRoadmap("Export Test", "2027-01-01"), { storage: store1 });
  const [first] = await store1.getAll("todoItems");
  await toggleTodoDone(first.id, true, store1);

  const exported = await createTodoExportPayload(store1);
  assert.equal(exported.app, "lakshya-todo");
  assert.equal(exported.sources.length, 1);
  assert.equal(exported.items.filter((i) => i.done).length, 1);

  const store2 = createMemoryAdapter();
  const reimp = await importTodoPayload(exported, { storage: store2 });
  assert.equal(reimp.ok, true);
  assert.equal((await store2.getAll("todoItems")).filter((i) => i.done).length, 1);
});

test("listExistingTodoTags and deleteTodoTags remove only checked tags and leave others intact", async () => {
  const store = createMemoryAdapter();
  const custom = await addCustomTodo({ date: "2027-01-01", title: "Custom errand", minutes: 20 }, store);
  const resA = await importTodoPayload(makeSampleRoadmap("AI/ML Roadmap", "2027-01-01"), { storage: store });
  const resB = await importTodoPayload(makeSampleRoadmap("College Calendar", "2027-01-01"), { storage: store });

  const tags = listExistingTodoTags(await store.getAll("todoSources"), await store.getAll("todoItems"));
  assert.equal(tags.length, 3);
  assert.equal(tags.find((t) => t.id === resA.source.id).count, 2);
  assert.equal(tags.find((t) => t.id === resB.source.id).count, 2);
  assert.equal(tags.find((t) => t.id === "custom").count, 1);

  // Remove only AI/ML Roadmap
  const deleted = await deleteTodoTags([resA.source.id], store);
  assert.equal(deleted.deletedItems, 2);
  assert.equal(deleted.deletedSources, 1);

  const remainingSources = await store.getAll("todoSources");
  const remainingItems = await store.getAll("todoItems");
  assert.equal(remainingSources.length, 1);
  assert.equal(remainingSources[0].id, resB.source.id);
  assert.equal(remainingItems.length, 3); // 1 custom + 2 College Calendar
  assert.ok(remainingItems.some((it) => it.id === custom.id));

  // Remove custom tag
  const deletedCustom = await deleteTodoTags(["custom"], store);
  assert.equal(deletedCustom.deletedItems, 1);
  assert.equal(deletedCustom.deletedSources, 0);
  assert.equal((await store.getAll("todoItems")).length, 2);
  assert.equal((await store.getAll("todoSources")).length, 1);
});
