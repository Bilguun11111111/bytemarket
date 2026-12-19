/*
   logic.js — «чистые» функции без работы со страницей (задачи 1 и 2 от преподавателя).

   Чистая функция получает данные и возвращает результат, ничего не меняя вокруг:
   не трогает страницу, не меняет входные массивы. Такие функции легко проверять тестами
   (файл tests/logic.test.js, запуск в папке проекта: node --test).

   tryAddToCompare используется на сайте: на ней работает сравнение у гостя (product.js, compare.js).
*/


/*
   Задача 1. Фильтр каталога.
     products — массив товаров { id, name, category, brand, price };
     filters  — { category, brand, minPrice, maxPrice, query }:
       category / brand: "all" — не фильтровать;
       minPrice / maxPrice: 0 — нет границы; если обе больше 0 и minPrice > maxPrice — пустой массив;
       query — часть названия без учёта регистра.
   Возвращает НОВЫЙ массив в исходном порядке, входной массив не меняется
   (filter всегда создаёт новый массив).

   const имя = (параметры) => { ... } — стрелочная функция, сохранённая в константу.
   Это короткая запись function имя(параметры) { ... }.
*/
const filterProducts = (products, filters) => {
  // «от» больше «до» — ни один товар не подходит
  if (filters.minPrice > 0 && filters.maxPrice > 0 && filters.minPrice > filters.maxPrice) {
    return [];
  }
  const query = filters.query.trim().toLowerCase();

  /*
     Цепочка filter со стрелочными функциями: каждый filter оставляет товары,
     для которых условие true, и передаёт новый массив следующему filter.
     (product) => условие — стрелочная функция: короткая запись function (product) { return условие; }.
     Каждое условие читается так: «фильтр выключен ИЛИ товар подходит».
     || — «или»: если левая часть true (фильтр выключен), правая уже не проверяется.
  */
  return products
    .filter((product) => filters.category === "all" || product.category === filters.category)
    .filter((product) => filters.brand === "all" || product.brand === filters.brand)
    .filter((product) => filters.minPrice <= 0 || product.price >= filters.minPrice)
    .filter((product) => filters.maxPrice <= 0 || product.price <= filters.maxPrice)
    .filter((product) => query === "" || product.name.toLowerCase().includes(query));
};


/*
   Задача 2. Добавление в сравнение.
     current  — список сравнения [{ id, category }, ...];
     product  — товар { id, category } или null (товар не найден);
     maxCount — сколько товаров можно сравнивать.
   Возвращает { ok, items, error }, входной список не меняет:
     нет товара              → ok: false, error: "not_found";
     товар уже в списке      → ok: true,  error: "already", список без изменений;
     в списке уже maxCount   → ok: false, error: "full";
     другая категория        → ok: false, error: "category";
     иначе товар добавляется в конец → ok: true, error: null.
   [...current] — копия списка (... «разворачивает» элементы старого массива в новый);
   [...current, новыйТовар] — новый массив: все старые элементы и новый в конце.
*/
const tryAddToCompare = (current, product, maxCount) => {
  if (product === null) {
    return { ok: false, items: [...current], error: "not_found" };
  }
  // some — есть ли в списке хотя бы один товар с таким же id (true / false).
  if (current.some((item) => item.id === product.id)) {
    return { ok: true, items: [...current], error: "already" };
  }
  if (current.length >= maxCount) {
    return { ok: false, items: [...current], error: "full" };
  }
  if (current.length > 0 && current[0].category !== product.category) {
    return { ok: false, items: [...current], error: "category" };
  }
  return { ok: true, items: [...current, { id: product.id, category: product.category }], error: null };
};


/*
   Для тестов в Node.js: там нет страницы, и функции нужно «экспортировать».
   В браузере переменной module нет, поэтому эта строка ничего не делает.
*/
if (typeof module !== "undefined") {
  module.exports = { filterProducts, tryAddToCompare };   // то же, что { filterProducts: filterProducts, ... }
}
