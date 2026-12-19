/*
   compare.js — страница сравнения (compare.html).

   Вошедший пользователь: список хранится на сервере, в базе (таблица compare), запрос GET /api/compare.
   Гость: список хранится в браузере (localStorage, функции getGuestCompare/saveGuestCompare из common.js);
   данные товаров запрашиваем у сервера по номерам. После входа список переносится в аккаунт.
   Таблица: в колонках товары, в строках характеристики. Самая низкая цена подсвечивается зелёным.
   COMPARE_MAX (сколько товаров можно сравнивать) объявлен в common.js.
*/

// true — сравнение гостя (в браузере), false — вошедшего пользователя (на сервере).
let isGuest = false;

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


/* ---------- Загрузка списка сравнения ---------- */

/* Показать сообщение об ошибке вместо таблицы. */
function showCompareError(text) {
  compareWrap.classList.add("is-hidden");
  clearButton.classList.add("is-hidden");
  compareEmpty.classList.add("is-hidden");
  compareInfo.textContent = text;
}

/*
   Сначала узнаём, кто вошёл (loadCurrentUser из common.js).
   Вошёл — берём список с сервера. Ответы сервера:
     200 — массив товаров → строим таблицу;
     401 — сессия закончилась → показываем гостевое сравнение;
     другой код (500 и т. п.) — сообщение об ошибке, а НЕ таблица (в ответе не список товаров).
*/
function loadCompare() {
  loadCurrentUser(function (user) {
    if (user === null) {
      loadGuestCompare();
      return;
    }
    sendRequest("GET", "/api/compare")
      .then(function (result) {
        if (result.status === 401) {
          loadGuestCompare();
          return;
        }
        if (!result.ok || !Array.isArray(result.data)) {
          showCompareError("Не удалось загрузить сравнение: " + errorText(result.data));
          return;
        }
        isGuest = false;
        compareLogin.classList.add("is-hidden");
        renderCompare(result.data);
      })
      .catch(function () {
        showCompareError("Не удалось загрузить сравнение. Проверьте, что сервер запущен.");
      });
  });
}

/*
   Сравнение гостя: номера товаров берём из браузера, данные каждого товара — с сервера.
   Promise.all ждёт, пока придут ответы на ВСЕ запросы, и отдаёт их массивом в том же порядке.
   Товары, которых больше нет в каталоге (ответ не ok), убираем из списка.
*/
function loadGuestCompare() {
  isGuest = true;
  compareLogin.classList.remove("is-hidden");   // подсказка: войдите, чтобы сохранить в аккаунте
  const list = getGuestCompare();
  const requests = [];
  for (let i = 0; i < list.length; i++) {
    requests.push(sendRequest("GET", "/api/products/" + list[i].id));
  }
  Promise.all(requests)
    .then(function (results) {
      const items = [];
      const kept = [];
      for (let i = 0; i < results.length; i++) {
        if (results[i].ok) {
          items.push(results[i].data);
          kept.push(list[i]);
        }
      }
      saveGuestCompare(kept);
      updateCompareCount(null);
      renderCompare(items);
    })
    .catch(function () {
      showCompareError("Не удалось загрузить товары для сравнения. Проверьте, что сервер запущен.");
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
  // Все товары в сравнении из одной категории (проверяют сервер и tryAddToCompare), поэтому берём её у первого.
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
      const id = Number(this.dataset.id);
      if (isGuest) {
        // Гость: убираем товар из списка в браузере. filter — новый массив без этого товара.
        saveGuestCompare(getGuestCompare().filter(function (item) { return item.id !== id; }));
        updateCompareCount(null);
        loadCompare();
        return;
      }
      sendRequest("DELETE", "/api/compare/" + id).then(function () {
        loadCompare();
        loadCurrentUser(updateCompareCount);   // счётчик в меню (common.js)
      });
    });
    cell.appendChild(button);
    buttonCells.push(cell);
  }
  compareTable.appendChild(createRow("Действие", buttonCells));
}


/*
   Кнопка «Очистить сравнение»: у гостя — пустой список в браузере,
   у вошедшего — DELETE /api/compare (сервер удаляет весь список пользователя).
*/
clearButton.addEventListener("click", function () {
  if (isGuest) {
    saveGuestCompare([]);
    updateCompareCount(null);
    loadCompare();
    return;
  }
  sendRequest("DELETE", "/api/compare").then(function () {
    loadCompare();
    loadCurrentUser(updateCompareCount);
  });
});

loadCompare();
