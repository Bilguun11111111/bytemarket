/*
   product.js — страница товара (product.html).

   Ссылки «Подробнее» в каталоге ведут на адрес вида product.html?id=3.
   Скрипт достаёт номер товара из адреса и запрашивает этот товар у сервера:
   GET /api/products/3 — сервер находит его в базе SQLite и отвечает данными в JSON.
   Так одна страница-шаблон показывает любой товар из базы.

   Номера «по умолчанию» нет: без id в адресе (пункт меню «Товар»), с мусором (?id=abc)
   или с несуществующим номером (?id=99) показывается «Товар не найден».
*/

/* ---------- 1. Номер товара из адреса ---------- */
/*
   window.location.search — часть адреса после «?», например "?id=3".
   URLSearchParams помогает достать значение параметра id (или null, если его нет).
   Регулярное выражение /^[0-9]+$/ проверяет, что строка состоит только из цифр:
   "3" — подходит, "abc", "3x", "-1", "" — нет. Такой номер даже не отправляем на сервер.
*/
const urlParams = new URLSearchParams(window.location.search);
const rawId = urlParams.get("id");
let productId = null;
if (rawId !== null && /^[0-9]+$/.test(rawId) && Number(rawId) > 0) {
  productId = Number(rawId);
}

// Сюда сохраним товар, когда он придёт с сервера (пока null — «ещё нет»).
let product = null;
// Кто вошёл (узнаём у сервера при открытии страницы). null — гость.
let currentUser = null;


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

  // Таблица характеристик: очищаем и заполняем строками <tr><th>..</th><td>..</td></tr>
  const specsBody = document.getElementById("specs-body");
  specsBody.innerHTML = "";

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
  document.getElementById("specs-section").classList.remove("is-hidden");

  // Товар загружен — теперь кнопку «Добавить к сравнению» можно нажимать.
  compareButton.disabled = false;
}

/*
   Товар не найден: нет номера в адресе, номер не число или такого товара нет в базе.
   reason — пояснение, почему товара нет. Кнопка сравнения остаётся выключенной и скрывается.
*/
function showNotFound(reason) {
  document.getElementById("product-name").textContent = "Товар не найден";
  const description = document.getElementById("product-description");
  description.textContent = reason + " ";
  const link = document.createElement("a");
  link.href = "catalog.html";
  link.textContent = "Перейти в каталог";
  description.appendChild(link);
  document.getElementById("product-price").textContent = "";
  document.getElementById("product-meta").textContent = "";
  document.getElementById("product-image").classList.add("is-hidden");
  document.getElementById("specs-section").classList.add("is-hidden");
  compareButton.classList.add("is-hidden");
  document.title = "Товар не найден — БайтМаркет";
}


/* ---------- 3. Цена в долларах и евро (из внешнего API) ---------- */
/*
   loadRates — функция из common.js: загружает курс ЦБ через fetch
   и потом вызывает эту функцию, передав в неё курсы.
   Цена в долларах = цена в рублях / курс доллара. Math.round — округление до целого.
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

/* Тексты для ответов функции tryAddToCompare (logic.js) — для гостевого сравнения. */
const GUEST_MESSAGES = {
  already: "Этот товар уже в сравнении.",
  full: "В сравнении уже 3 товара. Уберите один, чтобы добавить новый.",
  category: "Сравнивать можно только товары одной категории. Очистите сравнение, чтобы выбрать другую категорию.",
  not_found: "Товар не найден."
};

/*
   Вошедший пользователь: POST /api/compare/номер — сервер добавит товар в его список в базе.
   Ответы сервера: 200 — добавлен (или «уже в сравнении»); 400 — уже 3 товара или другая категория.

   Гость: список хранится в браузере. Проверки (не больше 3, одна категория, без повторов)
   делает функция tryAddToCompare из logic.js. После входа список переносится в аккаунт,
   и там те же проверки повторяет сервер.
*/
compareButton.addEventListener("click", function () {
  if (product === null) {
    return;   // товар ещё не загрузился (кнопка в это время и так выключена)
  }
  compareMessage.textContent = "";

  if (currentUser === null) {
    const result = tryAddToCompare(getGuestCompare(), { id: product.id, category: product.category }, COMPARE_MAX);
    saveGuestCompare(result.items);
    compareMessage.textContent = result.error === null ? "Товар добавлен в сравнение." : GUEST_MESSAGES[result.error];
    if (result.error === null) {
      compareMessage.appendChild(document.createTextNode(" Войдите, чтобы сохранить сравнение в аккаунте."));
    }
    updateCompareCount(null);
    return;
  }

  sendRequest("POST", "/api/compare/" + product.id)
    .then(function (result) {
      compareMessage.textContent = result.ok ? result.data.message : errorText(result.data);
      updateCompareCount(currentUser);
    })
    .catch(function () {
      compareMessage.textContent = "Не удалось связаться с сервером.";
    });
});


/* ---------- Запуск ---------- */
/*
   Кнопка выключена в разметке (атрибут disabled) и включается в showProduct,
   когда товар уже пришёл с сервера, — поэтому клик до загрузки ничего не ломает.
*/
loadCurrentUser(function (user) {
  currentUser = user;
});

if (rawId === null) {
  showNotFound("В адресе не указан номер товара — выберите товар в каталоге.");
} else if (productId === null) {
  showNotFound("Номер товара в адресе указан неверно.");
} else {
  sendRequest("GET", "/api/products/" + productId)
    .then(function (result) {
      if (result.ok) {
        product = result.data;
        showProduct(product);
        loadRates(showPriceInCurrency);
      } else if (result.status === 404) {
        showNotFound("Такого товара нет в каталоге.");
      } else {
        showNotFound(errorText(result.data));
      }
    })
    .catch(function () {
      showNotFound("Не удалось загрузить товар. Проверьте, что сервер запущен.");
    });
}
