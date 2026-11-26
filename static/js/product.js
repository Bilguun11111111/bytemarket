/*
   product.js — страница товара (product.html).

   Ссылки «Подробнее» в каталоге ведут на адрес вида product.html?id=3.
   Скрипт достаёт номер товара из адреса и запрашивает этот товар у сервера:
   GET /api/products/3 — сервер находит его в базе SQLite и отвечает данными в JSON.
   Так одна страница-шаблон показывает любой товар из базы.
*/

/* ---------- 1. Номер товара из адреса ---------- */
/*
   window.location.search — часть адреса после «?», например "?id=3".
   URLSearchParams помогает достать значение параметра id.
   Number("3") превращает строку в число 3.
   Если id в адресе нет (просто product.html) — показываем товар № 1.
*/
const urlParams = new URLSearchParams(window.location.search);
let productId = 1;
if (urlParams.get("id") !== null) {
  productId = Number(urlParams.get("id"));
}

// Сюда сохраним товар, когда он придёт с сервера (пока null — «ещё нет»).
let product = null;


/* ---------- 2. Заполнение страницы ---------- */
function showProduct(item) {
  // textContent — заменить текст внутри элемента
  document.getElementById("product-name").textContent = item.name;
  document.getElementById("product-description").textContent = item.description;
  document.getElementById("product-price").textContent = formatPrice(item.price);

  /*
     Строка «Категория: Ноутбуки · Производитель: Lenovo».
     Категория — ссылка на каталог, где сразу выбрана эта категория (catalog.html?category=laptop).
  */
  const meta = document.getElementById("product-meta");
  meta.innerHTML = "";
  meta.appendChild(document.createTextNode("Категория: "));
  const categoryLink = document.createElement("a");
  categoryLink.href = "catalog.html?category=" + item.category;
  categoryLink.textContent = item.category_name;
  meta.appendChild(categoryLink);
  meta.appendChild(document.createTextNode(" · Производитель: " + item.brand));

  // У картинки меняем атрибуты src (путь к файлу) и alt (описание)
  const image = document.getElementById("product-image");
  image.src = item.image;
  image.alt = item.name;

  // Заголовок вкладки браузера
  document.title = item.name + " — БайтМаркет";

  // Таблица характеристик: очищаем и заполняем заново строками <tr><th>..</th><td>..</td></tr>
  const specsBody = document.getElementById("specs-body");
  specsBody.innerHTML = "";   // удалить старые строки

  /*
     for...in перебирает все ключи объекта specs:
     key — название характеристики («Процессор»), item.specs[key] — её значение.
     createElement создаёт новый тег, appendChild вставляет его внутрь другого.
  */
  for (const key in item.specs) {
    const row = document.createElement("tr");

    const nameCell = document.createElement("th");
    nameCell.textContent = key;

    const valueCell = document.createElement("td");
    valueCell.textContent = item.specs[key];

    row.appendChild(nameCell);
    row.appendChild(valueCell);
    specsBody.appendChild(row);
  }
}

/* Если товар не найден (например, product.html?id=99) — показываем сообщение. */
function showNotFound() {
  document.getElementById("product-name").textContent = "Товар не найден";
  document.getElementById("product-description").textContent =
    "Такого товара нет в каталоге. Вернитесь в каталог и выберите другой.";
  document.getElementById("product-price").textContent = "";
  document.getElementById("product-meta").textContent = "";
  document.getElementById("specs-section").classList.add("is-hidden");
  document.getElementById("compare-button").classList.add("is-hidden");
}


/* ---------- 3. Цена в долларах и евро (из внешнего API) ---------- */
/*
   loadRates — функция из common.js: загружает курс ЦБ через fetch
   и потом вызывает эту функцию, передав в неё курсы.
   Цена в долларах = цена в рублях / курс доллара.
   Math.round — округление до целого.
*/
function showPriceInCurrency(rates) {
  const element = document.getElementById("price-currency");
  if (rates === null || product === null) {
    element.textContent = "";
    return;
  }
  const usd = Math.round(product.price / rates.usd);
  const eur = Math.round(product.price / rates.eur);
  element.textContent = "≈ " + usd + " $ или " + eur + " € по курсу ЦБ РФ";
}


/* ---------- 4. Кнопка «Добавить к сравнению» ---------- */
const compareButton = document.getElementById("compare-button");
const compareMessage = document.getElementById("compare-message");

/*
   По клику отправляем на сервер POST /api/compare/номер — сервер добавит товар
   в список сравнения ЭТОГО пользователя в базе данных.
   Ответы сервера:
     200 — добавлен (или «уже в сравнении»), текст в result.data.message;
     400 — в сравнении уже 3 товара, текст ошибки в result.data.detail;
     401 — пользователь не вошёл: показываем ссылку на страницу входа.
*/
compareButton.addEventListener("click", function () {
  sendRequest("POST", "/api/compare/" + product.id).then(function (result) {
    compareMessage.textContent = "";
    if (result.ok) {
      compareMessage.textContent = result.data.message;
      updateCompareCount();   // обновить счётчик в меню (common.js)
    } else if (result.status === 401) {
      compareMessage.textContent = "Чтобы сравнивать товары, ";
      const link = document.createElement("a");
      link.href = "profile.html";
      link.textContent = "войдите в аккаунт";
      compareMessage.appendChild(link);
      compareMessage.appendChild(document.createTextNode("."));
    } else {
      compareMessage.textContent = result.data.detail;
    }
  });
});


/* ---------- Запуск: запрос товара у сервера ---------- */
/*
   sendRequest — из common.js. Если сервер ответил 404 (такого товара нет) — «Товар не найден».
*/
sendRequest("GET", "/api/products/" + productId).then(function (result) {
  if (result.ok) {
    product = result.data;
    showProduct(product);
    loadRates(showPriceInCurrency);
  } else {
    showNotFound();
  }
});
