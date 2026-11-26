/*
   catalog.js — фильтры, сортировка и поиск в каталоге (страница catalog.html).

   Как это работает:
   - товары приходят с сервера: запрос GET /api/products, сервер берёт их из базы SQLite;
   - скрипт создаёт карточки (createProductCard из common.js) с атрибутами
     data-category, data-brand и data-price;
   - скрипт читает выбранные пользователем значения фильтров
     (категория, производитель, цена от и до, поиск);
   - перебирает все карточки и прячет те, что не подходят (добавляет класс is-hidden);
   - при сортировке переставляет карточки в нужном порядке.
*/

/* ---------- Находим нужные элементы страницы ---------- */
/*
   getElementById — найти один элемент по его id.
   querySelector — найти первый элемент по CSS-селектору (как в style.css).
*/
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
const searchForm = document.querySelector(".search");
const searchInput = document.querySelector(".search input");


/* ---------- Список производителей ---------- */
/*
   Заполнить список «Производитель» производителями товаров выбранной категории.
   Например, для «Мыши» — Logitech и Razer. Так в списке нет производителей,
   у которых в этой категории нет товаров.
*/
function fillBrands() {
  const category = categorySelect.value;
  const selected = brandSelect.value;          // что было выбрано — постараемся сохранить
  const cards = productList.querySelectorAll(".card");

  // Собираем производителей без повторов в массив brands.
  const brands = [];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (category !== "all" && card.dataset.category !== category) {
      continue;   // товар другой категории — пропускаем
    }
    if (!brands.includes(card.dataset.brand)) {
      brands.push(card.dataset.brand);
    }
  }
  brands.sort();   // по алфавиту

  // Пересоздаём список: сначала «Все», потом производители.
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

  // Если выбранный раньше производитель есть и в новой категории — оставляем его выбранным.
  if (brands.includes(selected)) {
    brandSelect.value = selected;
  }
}


/* ---------- Проверка цены ---------- */
/*
   Прочитать число из поля цены. Ошибки показываем сами, по-русски, под полями
   (у формы стоит novalidate, поэтому всплывающие подсказки браузера на английском не появляются).
   validity.badInput — браузер не смог прочитать число (например, введено «1e»).
   Возвращает число или 0, если поле пустое или с ошибкой (0 — значит «без ограничения»).
*/
function readPrice(input) {
  if (input.validity.badInput) {
    priceError.textContent = "Введите число, например 50000.";
    return 0;
  }
  const value = Number(input.value);   // Number("") даёт 0
  if (value < 0) {
    priceError.textContent = "Цена не может быть отрицательной.";
    return 0;
  }
  return value;
}


/* ---------- Главная функция: применить фильтры, поиск и сортировку ---------- */
function applyFilters() {
  // 1. Читаем, что выбрал пользователь.
  const category = categorySelect.value;               // "all", "laptop", "mouse"...
  const brand = brandSelect.value;                     // "all", "Logitech"...
  const query = searchInput.value.trim().toLowerCase(); // trim — убрать пробелы по краям, toLowerCase — маленькие буквы

  priceError.textContent = "";
  let minPrice = readPrice(priceMinInput);
  let maxPrice = readPrice(priceMaxInput);
  if (minPrice > 0 && maxPrice > 0 && minPrice > maxPrice) {
    priceError.textContent = "Цена «от» больше цены «до».";
    minPrice = 0;
    maxPrice = 0;
  }
  // Красная рамка у полей цены, если есть ошибка.
  const hasError = (priceError.textContent !== "");
  priceMinInput.classList.toggle("invalid", hasError);
  priceMaxInput.classList.toggle("invalid", hasError);

  // 2. Получаем все карточки. querySelectorAll возвращает список, Array.from делает из него обычный массив.
  const cards = Array.from(productList.querySelectorAll(".card"));

  // 3. Перебираем карточки и решаем, показывать ли каждую.
  let visibleCount = 0;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    // dataset — доступ к атрибутам data-*: data-category → dataset.category
    const cardPrice = Number(card.dataset.price);
    const cardName = card.querySelector("h3").textContent.toLowerCase();

    let show = true;

    // Фильтр по категории (если выбрано не «Все»)
    if (category !== "all" && card.dataset.category !== category) {
      show = false;
    }
    // Фильтр по производителю
    if (brand !== "all" && card.dataset.brand !== brand) {
      show = false;
    }
    // Фильтр по цене «от» и «до» (если поле заполнено, то есть больше 0)
    if (minPrice > 0 && cardPrice < minPrice) {
      show = false;
    }
    if (maxPrice > 0 && cardPrice > maxPrice) {
      show = false;
    }
    // Поиск: название товара должно содержать введённый текст
    if (query !== "" && !cardName.includes(query)) {
      show = false;
    }

    // classList.toggle(класс, условие): добавляет класс, если условие true, иначе убирает.
    // Класс is-hidden в style.css прячет элемент (display: none).
    card.classList.toggle("is-hidden", !show);

    if (show) {
      visibleCount++;
    }
  }

  // 4. Сортировка. sort сравнивает две карточки a и b:
  //    отрицательный результат — a раньше b, положительный — b раньше a.
  const sortType = sortSelect.value;
  cards.sort(function (a, b) {
    if (sortType === "price-asc") {
      return Number(a.dataset.price) - Number(b.dataset.price);   // сначала дешёвые
    }
    if (sortType === "price-desc") {
      return Number(b.dataset.price) - Number(a.dataset.price);   // сначала дорогие
    }
    if (sortType === "name") {
      // localeCompare сравнивает строки по алфавиту с учётом русского языка
      const nameA = a.querySelector("h3").textContent;
      const nameB = b.querySelector("h3").textContent;
      return nameA.localeCompare(nameB, "ru");
    }
    return Number(a.dataset.id) - Number(b.dataset.id);           // по умолчанию — исходный порядок
  });

  // appendChild переносит существующую карточку в конец списка.
  // Перенося все карточки по очереди, мы выстраиваем их в отсортированном порядке.
  for (let i = 0; i < cards.length; i++) {
    productList.appendChild(cards[i]);
  }

  // 5. Показываем, сколько найдено, и сообщение, если ничего не найдено.
  resultCount.textContent = "найдено: " + visibleCount;
  emptyMessage.classList.toggle("is-hidden", visibleCount > 0);
}


/* ---------- Сброс фильтров ---------- */
function resetFilters() {
  categorySelect.value = "all";
  fillBrands();
  brandSelect.value = "all";
  priceMinInput.value = "";
  priceMaxInput.value = "";
  sortSelect.value = "default";
  searchInput.value = "";
  applyFilters();
}


/* ---------- Подписываемся на события ---------- */
/*
   addEventListener(событие, функция) — «когда произойдёт событие, вызови функцию».
   "submit" — отправка формы, "change" — выбрано другое значение в списке,
   "input" — пользователь печатает в поле (срабатывает на каждый символ).
*/

// Кнопка «Применить». event.preventDefault() отменяет обычную отправку формы
// (иначе страница перезагрузится), вместо этого фильтруем сами.
filtersForm.addEventListener("submit", function (event) {
  event.preventDefault();
  applyFilters();
});

// При смене категории сначала обновляем список производителей, потом фильтруем.
categorySelect.addEventListener("change", function () {
  fillBrands();
  applyFilters();
});

// Остальные фильтры применяются сразу, без нажатия «Применить».
brandSelect.addEventListener("change", applyFilters);
sortSelect.addEventListener("change", applyFilters);
priceMinInput.addEventListener("input", applyFilters);
priceMaxInput.addEventListener("input", applyFilters);

// Поиск в шапке: на странице каталога ищем сразу, по мере ввода.
searchInput.addEventListener("input", applyFilters);
searchForm.addEventListener("submit", function (event) {
  event.preventDefault();
  applyFilters();
});

resetButton.addEventListener("click", resetFilters);


/* ---------- При открытии страницы ---------- */
/*
   Адрес страницы может содержать параметры:
     catalog.html?q=ноутбук       — поиск из шапки другой страницы;
     catalog.html?category=mouse  — сразу открыть категорию (ссылка со страницы товара).
   URLSearchParams достаёт значения параметров из адреса.
*/
const params = new URLSearchParams(window.location.search);
const startQuery = params.get("q");
if (startQuery !== null) {
  searchInput.value = startQuery;
}
const startCategory = params.get("category");
if (startCategory !== null) {
  categorySelect.value = startCategory;
  if (categorySelect.value === "") {      // такой категории нет в списке — показываем все
    categorySelect.value = "all";
  }
}

/*
   Загрузка товаров с сервера. sendRequest — функция из common.js (fetch к /api/products).
   Когда ответ придёт: для каждого товара создаём карточку и вставляем в список,
   заполняем список производителей и применяем фильтры. Если сервер не ответил — пишем об ошибке.
*/
resultCount.textContent = "загрузка…";
sendRequest("GET", "/api/products")
  .then(function (result) {
    for (let i = 0; i < result.data.length; i++) {
      productList.appendChild(createProductCard(result.data[i]));
    }
    fillBrands();
    applyFilters();
  })
  .catch(function () {
    resultCount.textContent = "";
    emptyMessage.textContent = "Не удалось загрузить товары. Проверьте, что сервер запущен.";
    emptyMessage.classList.remove("is-hidden");
  });
