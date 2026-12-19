/*
   catalog.js — каталог: фильтры, поиск, сортировка и кнопка «Показать ещё» (страница catalog.html).

   Как это работает:
   - скрипт читает фильтры из полей формы и отправляет их на сервер:
       GET /api/catalog?category=mouse&brand=Logitech&min_price=1000&q=...&sort=price-asc&offset=0&limit=8
     Сервер (main.py) отбирает товары в базе SQLite и возвращает одну порцию (8 штук),
     общее количество подходящих товаров и список производителей категории;
   - кнопка «Показать ещё» запрашивает следующую порцию (offset — сколько товаров уже показано);
   - фильтры записываются в адрес страницы (catalog.html?category=mouse&brand=Logitech&min=1000...),
     поэтому ссылку с выбранными фильтрами можно сохранить или отправить, а «Обновить» их не сбросит.
*/

/* ---------- Находим нужные элементы страницы ---------- */
const filtersForm = document.getElementById("filters-form");
const categorySelect = document.getElementById("category");
const brandSelect = document.getElementById("brand");
const priceMinInput = document.getElementById("price-min");
const priceMaxInput = document.getElementById("price-max");
const priceError = document.getElementById("price-error");
const sortSelect = document.getElementById("sort");
const resetButton = document.getElementById("reset-filters");
const productList = document.getElementById("product-list");
const resultCount = document.getElementById("result-count");
const emptyMessage = document.getElementById("empty-message");
const moreButton = document.getElementById("show-more");
const searchForm = document.querySelector(".search");
const searchInput = document.querySelector(".search input");

const PAGE_SIZE = 8;     // сколько товаров загружать за раз (как PAGE_SIZE в main.py)
let shownCount = 0;      // сколько карточек уже на странице
let requestNumber = 0;   // номер последнего запроса (чтобы не показать ответ на устаревший запрос)


/* ---------- Проверка цены ---------- */
/*
   Прочитать цену из поля. Ошибки показываем сами, по-русски, под полями
   (у формы стоит novalidate, поэтому подсказки браузера на английском не появляются).
   validity.badInput — браузер не смог прочитать число (например, введено «1e»).
   Возвращает число (0 — поле пустое, «нет границы») или null, если в поле ошибка.
*/
function readPrice(input) {
  if (input.validity.badInput) {
    priceError.textContent = "Введите число, например 50000.";
    return null;
  }
  const value = Number(input.value);   // Number("") даёт 0
  if (value < 0) {
    priceError.textContent = "Цена не может быть отрицательной.";
    return null;
  }
  return value;
}


/* ---------- Фильтры ↔ адрес страницы ---------- */
/*
   Собрать выбранные фильтры в параметры адреса. URLSearchParams сам кодирует русские буквы.
   В адрес пишем только то, что отличается от значения по умолчанию, чтобы он был коротким.
*/
function filtersToParams() {
  const params = new URLSearchParams();
  const query = searchInput.value.trim();
  if (query !== "") params.set("q", query);
  if (categorySelect.value !== "all") params.set("category", categorySelect.value);
  if (brandSelect.value !== "all") params.set("brand", brandSelect.value);
  if (priceMinInput.value !== "") params.set("min", priceMinInput.value);
  if (priceMaxInput.value !== "") params.set("max", priceMaxInput.value);
  if (sortSelect.value !== "default") params.set("sort", sortSelect.value);
  return params;
}

/*
   Записать фильтры в адресную строку. history.replaceState меняет адрес
   без перезагрузки страницы и без новой записи в истории (кнопка «Назад» не «застревает»).
*/
function saveFiltersToAddress() {
  const text = filtersToParams().toString();
  history.replaceState(null, "", text === "" ? "catalog.html" : "catalog.html?" + text);
}

/*
   Список «Производитель»: сервер присылает производителей выбранной категории.
   selected — какого производителя выбрать (если он есть в новом списке).
*/
function fillBrands(brands, selected) {
  brandSelect.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "Все";
  brandSelect.appendChild(allOption);
  for (let i = 0; i < brands.length; i++) {
    const option = document.createElement("option");
    option.value = brands[i];
    option.textContent = brands[i];
    brandSelect.appendChild(option);
  }
  brandSelect.value = brands.includes(selected) ? selected : "all";
}


/* ---------- Загрузка товаров с сервера ---------- */
/*
   reset = true — фильтры изменились: очищаем список и загружаем первую порцию;
   reset = false — кнопка «Показать ещё»: добавляем следующую порцию к уже показанным.
*/
function loadProducts(reset) {
  // 1. Проверяем цены. Если в поле ошибка или «от» больше «до» — показываем пустой список,
  //    а не весь каталог «как без фильтра по цене».
  priceError.textContent = "";
  const minPrice = readPrice(priceMinInput);
  const maxPrice = readPrice(priceMaxInput);
  if (minPrice !== null && maxPrice !== null && minPrice > 0 && maxPrice > 0 && minPrice > maxPrice) {
    priceError.textContent = "Цена «от» больше цены «до».";
  }
  const priceWrong = (priceError.textContent !== "");
  priceMinInput.classList.toggle("invalid", priceWrong);
  priceMaxInput.classList.toggle("invalid", priceWrong);

  saveFiltersToAddress();
  requestNumber++;
  const myNumber = requestNumber;

  if (priceWrong) {
    productList.innerHTML = "";
    shownCount = 0;
    resultCount.textContent = "найдено: 0";
    emptyMessage.textContent = "Исправьте цену в фильтре — пока цена указана неверно, товары не показываются.";
    emptyMessage.classList.remove("is-hidden");
    moreButton.classList.add("is-hidden");
    return;
  }

  // 2. Параметры запроса к серверу (имена — как в функции get_catalog в main.py).
  const params = new URLSearchParams();
  params.set("category", categorySelect.value);
  params.set("brand", brandSelect.value);
  params.set("min_price", minPrice);
  params.set("max_price", maxPrice);
  params.set("q", searchInput.value.trim());
  params.set("sort", sortSelect.value);
  params.set("offset", reset ? 0 : shownCount);
  params.set("limit", PAGE_SIZE);

  if (reset) {
    resultCount.textContent = "загрузка…";
  }
  moreButton.disabled = true;

  sendRequest("GET", "/api/catalog?" + params.toString())
    .then(function (result) {
      // Пока шёл запрос, пользователь мог поменять фильтры — тогда этот ответ уже не нужен.
      if (myNumber !== requestNumber) {
        return;
      }
      moreButton.disabled = false;
      // Ошибка сервера (не только сети): сообщаем о сбое.
      if (!result.ok || !Array.isArray(result.data.items)) {
        showLoadError("Не удалось загрузить товары: " + errorText(result.data));
        return;
      }
      const data = result.data;
      if (reset) {
        productList.innerHTML = "";
        shownCount = 0;
        fillBrands(data.brands, brandSelect.dataset.wanted || brandSelect.value);
        brandSelect.dataset.wanted = "";
      }
      for (let i = 0; i < data.items.length; i++) {
        productList.appendChild(createProductCard(data.items[i]));   // createProductCard — из common.js
      }
      shownCount += data.items.length;

      resultCount.textContent = "найдено: " + data.total;
      emptyMessage.textContent = "По вашему запросу ничего не найдено. Измените фильтры или нажмите «Сбросить».";
      emptyMessage.classList.toggle("is-hidden", data.total > 0);
      // «Показать ещё» нужна, только если показаны не все подходящие товары.
      moreButton.classList.toggle("is-hidden", shownCount >= data.total);
    })
    .catch(function () {
      if (myNumber === requestNumber) {
        showLoadError("Не удалось загрузить товары. Проверьте, что сервер запущен.");
      }
    });
}

function showLoadError(text) {
  moreButton.disabled = false;
  moreButton.classList.add("is-hidden");
  resultCount.textContent = "";
  emptyMessage.textContent = text;
  emptyMessage.classList.remove("is-hidden");
}


/* ---------- Сброс фильтров ---------- */
function resetFilters() {
  categorySelect.value = "all";
  brandSelect.value = "all";
  priceMinInput.value = "";
  priceMaxInput.value = "";
  sortSelect.value = "default";
  searchInput.value = "";
  loadProducts(true);
}


/* ---------- Подписываемся на события ---------- */
/*
   addEventListener(событие, функция) — «когда произойдёт событие, вызови функцию».
   "change" — выбрано другое значение в списке, "input" — пользователь печатает в поле.
*/
filtersForm.addEventListener("submit", function (event) {
  event.preventDefault();   // не перезагружать страницу — загружаем товары сами
  loadProducts(true);
});

// Другая категория — у неё свои производители, поэтому выбор производителя сбрасываем.
categorySelect.addEventListener("change", function () {
  brandSelect.value = "all";
  loadProducts(true);
});
brandSelect.addEventListener("change", function () { loadProducts(true); });
sortSelect.addEventListener("change", function () { loadProducts(true); });
priceMinInput.addEventListener("input", function () { loadProducts(true); });
priceMaxInput.addEventListener("input", function () { loadProducts(true); });

// Поиск в шапке: на странице каталога ищем сразу, по мере ввода
// (по названию, краткому описанию и производителю — это делает сервер).
searchInput.addEventListener("input", function () { loadProducts(true); });
searchForm.addEventListener("submit", function (event) {
  event.preventDefault();
  loadProducts(true);
});

resetButton.addEventListener("click", resetFilters);
moreButton.addEventListener("click", function () { loadProducts(false); });


/* ---------- При открытии страницы ---------- */
/*
   Фильтры из адреса: catalog.html?q=ноутбук&category=laptop&brand=Lenovo&min=50000&max=90000&sort=price-asc
   URLSearchParams достаёт значения; если параметра нет, get возвращает null.
   Если значения нет в списке (например, category=abc), select.value станет "" — тогда ставим «Все».
*/
const startParams = new URLSearchParams(window.location.search);
if (startParams.get("q") !== null) searchInput.value = startParams.get("q");
if (startParams.get("category") !== null) {
  categorySelect.value = startParams.get("category");
  if (categorySelect.value === "") categorySelect.value = "all";
}
if (startParams.get("min") !== null) priceMinInput.value = startParams.get("min");
if (startParams.get("max") !== null) priceMaxInput.value = startParams.get("max");
if (startParams.get("sort") !== null) {
  sortSelect.value = startParams.get("sort");
  if (sortSelect.value === "") sortSelect.value = "default";
}
/*
   Список производителей ещё пустой (его пришлёт сервер), поэтому нужного производителя
   запоминаем в атрибуте data-wanted, а выбираем его, когда список заполнится.
   Чтобы первый запрос уже отфильтровал по производителю, временно добавляем этот пункт в список.
*/
if (startParams.get("brand") !== null) {
  const wanted = startParams.get("brand");
  brandSelect.dataset.wanted = wanted;
  const option = document.createElement("option");
  option.value = wanted;
  option.textContent = wanted;
  brandSelect.appendChild(option);
  brandSelect.value = wanted;
}

loadProducts(true);
