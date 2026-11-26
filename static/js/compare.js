/*
   compare.js — страница сравнения (compare.html).

   Список сравнения хранится на сервере, в базе данных, у каждого пользователя свой (таблица compare).
   Скрипт запрашивает его (GET /api/compare) и строит таблицу:
   в колонках товары, в строках характеристики. Самая низкая цена подсвечивается зелёным.
   Если пользователь не вошёл, сервер отвечает 401 — показываем предложение войти.
*/

// Сколько товаров можно сравнивать (такое же ограничение проверяет сервер в main.py).
const COMPARE_MAX = 3;

const compareTable = document.getElementById("compare-table");
const compareWrap = document.getElementById("compare-wrap");
const compareEmpty = document.getElementById("compare-empty");
const compareInfo = document.getElementById("compare-info");
const clearButton = document.getElementById("clear-compare");
const compareLogin = document.getElementById("compare-login");


/*
   Вспомогательная функция: создать строку таблицы.
   title — текст первой ячейки (название характеристики, тег th);
   cells — массив ячеек td, уже созданных заранее.
*/
function createRow(title, cells) {
  const row = document.createElement("tr");

  const titleCell = document.createElement("th");
  titleCell.textContent = title;
  row.appendChild(titleCell);

  for (let i = 0; i < cells.length; i++) {
    row.appendChild(cells[i]);
  }
  return row;
}

/* Создать обычную ячейку td с текстом. */
function createCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  return cell;
}


/* ---------- Загрузка списка сравнения с сервера ---------- */
/*
   sendRequest — из common.js. Ответ сервера:
     200 — в result.data массив товаров (с характеристиками) → строим таблицу;
     401 — никто не вошёл → прячем таблицу и показываем блок «Войдите».
*/
function loadCompare() {
  sendRequest("GET", "/api/compare").then(function (result) {
    if (result.status === 401) {
      compareWrap.classList.add("is-hidden");
      clearButton.classList.add("is-hidden");
      compareEmpty.classList.add("is-hidden");
      compareLogin.classList.remove("is-hidden");
      compareInfo.textContent = "";
      return;
    }
    compareLogin.classList.add("is-hidden");
    renderCompare(result.data);
  });
}


/* ---------- Построение таблицы ---------- */
/* items — массив товаров, который прислал сервер. */
function renderCompare(items) {
  // Если список пуст — прячем таблицу и показываем подсказку
  if (items.length === 0) {
    compareWrap.classList.add("is-hidden");
    clearButton.classList.add("is-hidden");
    compareEmpty.classList.remove("is-hidden");
    compareInfo.textContent = "";
    return;
  }
  compareWrap.classList.remove("is-hidden");
  clearButton.classList.remove("is-hidden");
  compareEmpty.classList.add("is-hidden");
  // Все товары в сравнении из одной категории (это проверяет сервер), поэтому берём её у первого.
  compareInfo.textContent = "Категория: " + items[0].category_name +
    ". Выбрано моделей: " + items.length + " из " + COMPARE_MAX + ".";

  // 3. Очищаем таблицу и строим заново
  compareTable.innerHTML = "";

  // Первая строка — названия товаров (ссылки на их страницы)
  const headerCells = [];
  for (let i = 0; i < items.length; i++) {
    const cell = document.createElement("th");
    const link = document.createElement("a");
    link.href = "product.html?id=" + items[i].id;
    link.textContent = items[i].name;
    cell.appendChild(link);
    headerCells.push(cell);
  }
  compareTable.appendChild(createRow("Характеристика", headerCells));

  // Строка с фото
  const photoCells = [];
  for (let i = 0; i < items.length; i++) {
    const cell = document.createElement("td");
    const image = document.createElement("img");
    image.src = items[i].image;
    image.alt = items[i].name;
    image.width = 120;
    image.height = 90;
    cell.appendChild(image);
    photoCells.push(cell);
  }
  compareTable.appendChild(createRow("Фото", photoCells));

  // Строка с ценой. Сначала ищем минимальную цену, потом подсвечиваем её классом best.
  let minPrice = items[0].price;
  for (let i = 1; i < items.length; i++) {
    if (items[i].price < minPrice) {
      minPrice = items[i].price;
    }
  }
  const priceCells = [];
  for (let i = 0; i < items.length; i++) {
    const cell = createCell(formatPrice(items[i].price));
    if (items.length > 1 && items[i].price === minPrice) {
      cell.classList.add("best");
    }
    priceCells.push(cell);
  }
  compareTable.appendChild(createRow("Цена", priceCells));

  // Список всех характеристик, которые есть хотя бы у одного товара (без повторов)
  const specNames = [];
  for (let i = 0; i < items.length; i++) {
    for (const key in items[i].specs) {
      if (!specNames.includes(key)) {
        specNames.push(key);
      }
    }
  }

  // Строка на каждую характеристику. Если у товара её нет — ставим прочерк «—».
  for (let s = 0; s < specNames.length; s++) {
    const name = specNames[s];
    const cells = [];
    for (let i = 0; i < items.length; i++) {
      const value = items[i].specs[name];
      if (value === undefined) {
        cells.push(createCell("—"));
      } else {
        cells.push(createCell(value));
      }
    }
    compareTable.appendChild(createRow(name, cells));
  }

  // Последняя строка — кнопки «Убрать»
  const buttonCells = [];
  for (let i = 0; i < items.length; i++) {
    const cell = document.createElement("td");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Убрать";
    // Запоминаем номер товара в самой кнопке через атрибут data-id
    button.dataset.id = items[i].id;
    /*
       По клику — DELETE /api/compare/номер: сервер удаляет товар из списка в базе.
       Когда сервер ответит, загружаем список заново и перестраиваем таблицу.
       this — нажатая кнопка, this.dataset.id — номер товара из её атрибута data-id.
    */
    button.addEventListener("click", function () {
      sendRequest("DELETE", "/api/compare/" + this.dataset.id).then(function () {
        updateCompareCount();   // счётчик в меню (common.js)
        loadCompare();
      });
    });
    cell.appendChild(button);
    buttonCells.push(cell);
  }
  compareTable.appendChild(createRow("Действие", buttonCells));
}


/* Кнопка «Очистить сравнение»: DELETE /api/compare — сервер удаляет весь список пользователя. */
clearButton.addEventListener("click", function () {
  sendRequest("DELETE", "/api/compare").then(function () {
    updateCompareCount();
    loadCompare();
  });
});

loadCompare();
