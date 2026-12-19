/*
   Тесты функций из static/js/logic.js (задачи 1 и 2).
   Запуск в папке проекта: node --test
   (Node сам находит файлы с именем *.test.js и выполняет их.)

   Тест — маленькая проверка: вызываем функцию с известными данными
   и сравниваем её ответ с правильным. Совпало — ✔, не совпало — ✖ и тест «падает».
*/

/* ---------- Подключение ---------- */
/*
   require — подключить модуль (готовый код) в Node.js.
   node:test и node:assert встроены в Node.js — ничего устанавливать не нужно.
     test   — функция, которая объявляет один тест: test("название", function () { проверки });
     assert — набор проверок. Если проверка не прошла, assert выбрасывает ошибку и тест падает.
*/
const test = require("node:test");
const assert = require("node:assert");

/*
   Берём наши функции из logic.js. Это работает благодаря module.exports в конце logic.js.
   { filterProducts, tryAddToCompare } — достаём из полученного объекта сразу две функции.
*/
const { filterProducts, tryAddToCompare } = require("../static/js/logic.js");


/* ---------- Тестовые данные ---------- */
/*
   Три товара в том же формате, что в задании: { id, name, category, brand, price }.
*/
const laptop = { id: 1, name: "Ноутбук Lenovo IdeaPad", category: "laptop", brand: "Lenovo", price: 74990 };
const mouse = { id: 12, name: "Мышь Logitech G305", category: "mouse", brand: "Logitech", price: 3990 };
const monitor = { id: 5, name: "Монитор Samsung Odyssey", category: "monitor", brand: "Samsung", price: 27990 };

/*
   ALL — фильтры «ничего не фильтровать»: "all" для категории и бренда, 0 для цен, пустой поиск.
   В тестах пишем { ...ALL, category: "mouse" } — это копия ALL, в которой заменено одно поле.
   ... (spread, «разворот») копирует все поля объекта ALL в новый объект.
*/
const ALL = { category: "all", brand: "all", minPrice: 0, maxPrice: 0, query: "" };


/* =================== Задача 1. filterProducts =================== */

/*
   Пример 1 из задания: ноутбук и мышь, category: "mouse" → только мышь.
   assert.deepStrictEqual(получили, ожидали) — сравнивает содержимое массивов и объектов
   (каждый элемент, каждое поле). Не совпало — тест падает.
*/
test("пример 1: category mouse → только мышь", function () {
  const result = filterProducts([laptop, mouse], { ...ALL, category: "mouse" });
  assert.deepStrictEqual(result, [mouse]);
});

/*
   Пример 2 из задания: minPrice 80000, maxPrice 10000 → [].
   «От» больше «до» — ни один товар не подходит, функция сразу возвращает пустой массив.
*/
test("пример 2: «от» 80000 больше «до» 10000 → пустой массив", function () {
  const result = filterProducts([laptop, mouse], { ...ALL, minPrice: 80000, maxPrice: 10000 });
  assert.deepStrictEqual(result, []);
});

/*
   Без фильтров функция возвращает все товары в том же порядке.
   assert.notStrictEqual(a, b) — проверяет, что a и b НЕ один и тот же массив.
   Так убеждаемся, что функция вернула НОВЫЙ массив, а не отдала исходный (требование задания).
*/
test("без фильтров — все товары в исходном порядке, новый массив", function () {
  const input = [laptop, mouse, monitor];
  const result = filterProducts(input, ALL);
  assert.deepStrictEqual(result, input);      // содержимое и порядок те же
  assert.notStrictEqual(result, input);       // но это другой массив
});

/*
   Остальные фильтры по одному:
     brand "Samsung"   → только монитор;
     minPrice 20000    → ноутбук и монитор (мышь дешевле 20000);
     maxPrice 27990    → мышь и монитор (граница включительно: монитор стоит ровно 27990);
     query "  LOGITECH " → мышь: пробелы по краям убираются, регистр не важен.
*/
test("бренд, границы цены и поиск без учёта регистра", function () {
  const input = [laptop, mouse, monitor];
  assert.deepStrictEqual(filterProducts(input, { ...ALL, brand: "Samsung" }), [monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, minPrice: 20000 }), [laptop, monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, maxPrice: 27990 }), [mouse, monitor]);
  assert.deepStrictEqual(filterProducts(input, { ...ALL, query: "  LOGITECH " }), [mouse]);
});

/*
   Функция не должна менять входной массив (требование задания).
   JSON.parse(JSON.stringify(...)) — полная копия массива «как было» до вызова.
   После вызова сравниваем исходный массив с этой копией — они должны совпасть.
*/
test("входной массив не меняется", function () {
  const input = [laptop, mouse];
  const copy = JSON.parse(JSON.stringify(input));
  filterProducts(input, { ...ALL, category: "mouse" });
  assert.deepStrictEqual(input, copy);
});


/* =================== Задача 2. tryAddToCompare =================== */
/*
   Функция возвращает объект { ok, items, error }:
     ok    — получилось ли (true / false);
     items — список сравнения после попытки;
     error — причина: null, "not_found", "already", "full" или "category".
   assert.strictEqual(a, b) — строгое сравнение простых значений (===): true, false, null, строки, числа.
*/

/*
   Пример 1 из задания: в списке laptop, добавляем monitor → error "category".
   Список при этом не меняется — в нём остаётся один ноутбук.
*/
test("пример 1: в списке laptop, добавляем monitor → category", function () {
  const r = tryAddToCompare([{ id: 1, category: "laptop" }], { id: 5, category: "monitor" }, 3);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, "category");
  assert.deepStrictEqual(r.items, [{ id: 1, category: "laptop" }]);
});

/*
   Пример 2 из задания: два laptop, добавляем третий при maxCount = 3 → ok: true, три элемента.
   Новый товар — в конце списка (items[2] — третий элемент, счёт с нуля).
   Последняя проверка: входной список current остался из двух элементов (вход не изменён).
*/
test("пример 2: два laptop + третий laptop при maxCount 3 → ok, три элемента", function () {
  const current = [{ id: 1, category: "laptop" }, { id: 2, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 3, category: "laptop" }, 3);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.items.length, 3);
  assert.deepStrictEqual(r.items[2], { id: 3, category: "laptop" });
  assert.strictEqual(current.length, 2);           // вход не изменился
});

/*
   Вместо товара передан null (товара нет) → ok: false, error "not_found", список пустой.
   Здесь сравниваем весь ответ целиком одним deepStrictEqual.
*/
test("нет товара → not_found", function () {
  const r = tryAddToCompare([], null, 3);
  assert.deepStrictEqual(r, { ok: false, items: [], error: "not_found" });
});

/*
   Товар уже в списке → ok: true, error "already", содержимое списка то же.
   notStrictEqual — items всё равно новый массив (копия), а не сам current: вход не отдаём наружу.
*/
test("товар уже есть → ok: true, already, список без изменений", function () {
  const current = [{ id: 1, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 1, category: "laptop" }, 3);
  assert.deepStrictEqual(r, { ok: true, items: current, error: "already" });
  assert.notStrictEqual(r.items, current);
});

/*
   В списке уже 3 товара при maxCount = 3 → четвёртый не добавляется: ok: false, error "full".
*/
test("список полон → full", function () {
  const current = [{ id: 1, category: "laptop" }, { id: 2, category: "laptop" }, { id: 3, category: "laptop" }];
  const r = tryAddToCompare(current, { id: 4, category: "laptop" }, 3);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, "full");
  assert.strictEqual(r.items.length, 3);
});
