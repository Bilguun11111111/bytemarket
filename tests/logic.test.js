/*
   Тесты функций из static/js/logic.js (задачи 1 и 2).
   Запуск в папке проекта: node --test
   node:test и node:assert встроены в Node.js — ничего устанавливать не нужно.
*/
const test = require("node:test");
const assert = require("node:assert");
const { filterProducts, tryAddToCompare } = require("../static/js/logic.js");

const laptop = { id: 1, name: "Ноутбук Lenovo IdeaPad", category: "laptop", brand: "Lenovo", price: 74990 };
const mouse = { id: 12, name: "Мышь Logitech G305", category: "mouse", brand: "Logitech", price: 3990 };
const monitor = { id: 5, name: "Монитор Samsung Odyssey", category: "monitor", brand: "Samsung", price: 27990 };
const ALL = { category: "all", brand: "all", minPrice: 0, maxPrice: 0, query: "" };

/* ---------- Задача 1 ---------- */

test("пример 1: category mouse → только мышь", function () {
  assert.deepStrictEqual(filterProducts([laptop, mouse], { ...ALL, category: "mouse" }), [mouse]);
});

test("пример 2: «от» 80000 больше «до» 10000 → пустой массив", function () {
  assert.deepStrictEqual(filterProducts([laptop, mouse], { ...ALL, minPrice: 80000, maxPrice: 10000 }), []);
});

test("без фильтров — все товары в исходном порядке, новый массив", function () {
  const input = [laptop, mouse, monitor];
  const result = filterProducts(input, ALL);
  assert.deepStrictEqual(result, input);
  assert.notStrictEqual(result, input);            // это другой массив
});

test("бренд, границы цены и поиск без учёта регистра", function () {
  const input = [laptop, mouse, monitor];
  assert.deepStrictEqual(filterProducts(input, { ...ALL, brand: "Samsung" }), [monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, minPrice: 20000 }), [laptop, monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, maxPrice: 27990 }), [mouse, monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, query: "  LOGITECH " }), [mouse]);
});

test("входной массив не меняется", function () {
  const input = [laptop, mouse];
  const copy = JSON.parse(JSON.stringify(input));
  filterProducts(input, { ...ALL, category: "mouse" });
  assert.deepStrictEqual(input, copy);
});

/* ---------- Задача 2 ---------- */

test("пример 1: в списке laptop, добавляем monitor → category", function () {
  const r = tryAddToCompare([{ id: 1, category: "laptop" }], { id: 5, category: "monitor" }, 3);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, "category");
  assert.deepStrictEqual(r.items, [{ id: 1, category: "laptop" }]);
});

test("пример 2: два laptop + третий laptop при maxCount 3 → ok, три элемента", function () {
  const current = [{ id: 1, category: "laptop" }, { id: 2, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 3, category: "laptop" }, 3);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.items.length, 3);
  assert.deepStrictEqual(r.items[2], { id: 3, category: "laptop" });
  assert.strictEqual(current.length, 2);           // вход не изменился
});

test("нет товара → not_found", function () {
  const r = tryAddToCompare([], null, 3);
  assert.deepStrictEqual(r, { ok: false, items: [], error: "not_found" });
});

test("товар уже есть → ok: true, already, список без изменений", function () {
  const current = [{ id: 1, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 1, category: "laptop" }, 3);
  assert.deepStrictEqual(r, { ok: true, items: current, error: "already" });
  assert.notStrictEqual(r.items, current);
});

test("список полон → full", function () {
  const current = [{ id: 1, category: "laptop" }, { id: 2, category: "laptop" }, { id: 3, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 4, category: "laptop" }, 3);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, "full");
  assert.strictEqual(r.items.length, 3);
});
