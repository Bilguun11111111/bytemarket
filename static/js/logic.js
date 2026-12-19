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
*/
function filterProducts(products, filters) {
  // «от» больше «до» — ни один товар не подходит
  if (filters.minPrice > 0 && filters.maxPrice > 0 && filters.minPrice > filters.maxPrice) {
    return [];
  }
  const query = filters.query.trim().toLowerCase();

  return products.filter(function (product) {
    if (filters.category !== "all" && product.category !== filters.category) {
      return false;
    }
    if (filters.brand !== "all" && product.brand !== filters.brand) {
      return false;
    }
    if (filters.minPrice > 0 && product.price < filters.minPrice) {
      return false;
    }
    if (filters.maxPrice > 0 && product.price > filters.maxPrice) {
      return false;
    }
    if (query !== "" && !product.name.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });
}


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
   current.slice() — копия списка; concat — новый массив с добавленным элементом.
*/
function tryAddToCompare(current, product, maxCount) {
  if (product === null) {
    return { ok: false, items: current.slice(), error: "not_found" };
  }
  for (let i = 0; i < current.length; i++) {
    if (current[i].id === product.id) {
      return { ok: true, items: current.slice(), error: "already" };
    }
  }
  if (current.length >= maxCount) {
    return { ok: false, items: current.slice(), error: "full" };
  }
  if (current.length > 0 && current[0].category !== product.category) {
    return { ok: false, items: current.slice(), error: "category" };
  }
  return { ok: true, items: current.concat([{ id: product.id, category: product.category }]), error: null };
}


/*
   Для тестов в Node.js: там нет страницы, и функции нужно «экспортировать».
   В браузере переменной module нет, поэтому эта строка ничего не делает.
*/
if (typeof module !== "undefined") {
  module.exports = { filterProducts: filterProducts, tryAddToCompare: tryAddToCompare };
}
